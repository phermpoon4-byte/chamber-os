#ifdef ARDUINO
#include <Arduino.h>
#include <esp_task_wdt.h>
#include "protocol.hpp"
#ifdef CHAMBER_DHT
#include <DHT.h>
DHT sensor(4, DHT22);
#else
#include <Wire.h>
#include <Adafruit_BME280.h>
constexpr int bmeAddress = 0x76;
Adafruit_BME280 sensor;
#endif

constexpr int heaterPin = 25, fanPin = 26, mistPin = 27, lightPin = 32, adcPin = 34;
Chamber chamber;
struct Board : Hardware {
    Sample cached;
    bool ready = false;
    uint32_t lastPoll = 0, lastGood = 0, lastClock = 0;
    uint64_t uptime = 0;
    Sample read() override {
        auto now = millis();
        uptime += uint32_t(now - lastClock);
        lastClock = now;
        cached.ms = now;
        // Noon at boot. Set schedule relative to this epoch without an RTC.
        cached.minute = (720 + uptime / 60000) % 1440;
        cached.lux = analogRead(adcPin) * 20000. / 4095; // calibrate to actual LDR
#ifdef CHAMBER_DHT
        if (!ready || now - lastPoll >= 2000) {
            lastPoll = now;
            ready = true;
            cached.temp = sensor.readTemperature();
            cached.rh = sensor.readHumidity();
            if (std::isfinite(cached.temp) && std::isfinite(cached.rh))
                lastGood = now;
        }
#else
        // The compensation routine can return a finite value even on bus loss.
        Wire.beginTransmission(bmeAddress);
        if (Wire.endTransmission() != 0) {
            ready = false;
        } else if (!ready) {
            ready = sensor.begin(bmeAddress);
        }
        if (ready) {
            cached.temp = sensor.readTemperature();
            cached.rh = sensor.readHumidity();
            if (std::isfinite(cached.temp) && std::isfinite(cached.rh))
                lastGood = now;
        } else {
            cached.temp = cached.rh = NAN;
        }
#endif
        cached.age = now - lastGood;
        return cached;
    }
    void drive(const Output &o) override {
        ledcWrite(0, lround(o.heater * 2.55));
        ledcWrite(1, lround(o.fan * 2.55));
        digitalWrite(mistPin, millis() % 20000 < o.mist * 200);
        digitalWrite(lightPin, o.led);
    }
} board;

void setup() {
    pinMode(mistPin, OUTPUT);
    pinMode(lightPin, OUTPUT);
    ledcSetup(0, 5000, 8);
    ledcSetup(1, 5000, 8);
    ledcAttachPin(heaterPin, 0);
    ledcAttachPin(fanPin, 1);
    board.drive({});
    Serial.begin(115200);
    const auto reason = esp_reset_reason();
    if (reason == ESP_RST_TASK_WDT || reason == ESP_RST_INT_WDT || reason == ESP_RST_WDT ||
        reason == ESP_RST_PANIC)
        chamber.watchdogRestart();
    esp_task_wdt_init(5, true);
    esp_task_wdt_add(nullptr);
#ifdef CHAMBER_DHT
    sensor.begin();
#else
    Wire.begin();
    board.ready = sensor.begin(bmeAddress);
#endif
}

void command(const char *line) {
    JsonDocument j;
    if (!deserializeJson(j, line)) {
        if (j["type"] == "log") {
            chamber.log([](const Record &r) {
                JsonDocument row;
                row["type"] = "log";
                row["ms"] = r.ms;
                row["temp"] = r.temp;
                row["rh"] = r.rh;
                row["heater"] = r.heater;
                row["state"] = r.state;
                Serial.println(encode(row).c_str());
            });
            return;
        }
        if (configure(chamber, j.as<JsonObjectConst>()))
            return;
    }
    Serial.println(errorLine);
}

void loop() {
    static uint32_t last = millis() - 500;
    if (millis() - last >= 500) {
        last = millis();
        chamber.tick(board);
        esp_task_wdt_reset();
        Serial.println(telemetry(chamber).c_str());
    }
    static char buf[513];
    static size_t used = 0;
    for (int n = 0; n < 64 && Serial.available(); ++n) {
        char b = Serial.read();
        if (b == '\n') {
            if (used < sizeof(buf)) {
                buf[used] = 0;
                command(buf);
            } else
                Serial.println(errorLine);
            used = 0;
        } else if (used < sizeof(buf))
            buf[used++] = b;
    }
    delay(1);
}
#endif
