#include "protocol.hpp"
#include <cassert>
#include <iostream>

struct Mock : Hardware {
    Sample s{0, 0, 720, 22, 50, 800};
    Output pins;
    Sample read() override { return s; }
    void drive(const Output &o) override { pins = o; }
    void cycle(Chamber &c) {
        s.ms += 500;
        c.tick(*this);
    }
    void shutdown(Chamber &c, std::string why) {
        cycle(c);
        assert(std::string(c.state) == "EMERGENCY_SHUTDOWN" && c.reason == why);
        assert(pins.heater == 0 && pins.mist == 0 && !pins.led && pins.fan == 100);
    }
};

void convergence(PID pid, double initial, double rate, double loss) {
    double x = initial, peak = x, drive = 0;
    for (int i = 0; i < 1800; ++i) {
        drive += (pid.step(x, .5) - drive) * .25;
        x += .5 * (rate * drive / 100 - loss * (x - initial));
        peak = std::max(x, peak);
    }
    double target = pid.gains.target;
    double overshoot = 100 * (peak - target) / (target - initial);
    std::cout << "Target " << target << " peak " << peak << " overshoot " << std::max(0., overshoot)
              << "% final " << x << std::endl;
    assert(overshoot < 5 && std::abs(x - target) < .1);
}
int main() {
    Chamber c;
    convergence(c.temperature, 22, .14, .008);
    convergence(c.humidity, 50, .45, .012);
    PID p({20, 2, 1, 8}, -100);
    for (int i = 0; i < 300; ++i)
        assert(p.step(-40, .5) == 100);
    assert(p.step(20, .5) == -100);
    assert(p.step(20, .5) == 0);
    p.tune({22, 2, 1, 8});
    assert(p.step(20, .5) == 5); // no derivative kick
    p.tune({22, 7, .1, 2});
    assert(p.step(20, .5) == 5);

    Mock h;
    h.cycle(c);
    assert(h.pins.heater > 0 && h.pins.led);
    h.s.temp = NAN;
    for (int i = 0; i < 4; ++i) {
        h.cycle(c);
        assert(std::string(c.state) == "SENSOR_WARNING" && h.pins.heater == 0);
    }
    h.shutdown(c, "SENSOR_INVALID");
    h.s.temp = 22;
    h.shutdown(c, "SENSOR_INVALID");
    c.requestReset();
    h.cycle(c);
    assert(h.pins.heater > 0);
    h.s.temp = 40;
    h.s.rh = NAN;
    h.shutdown(c, "OVER_TEMPERATURE");
    h.s.temp = 36;
    h.s.rh = 60;
    c.requestReset();
    h.shutdown(c, "OVER_TEMPERATURE");
    h.s.temp = 20;
    c.requestReset();
    h.cycle(c);
    assert(h.pins.heater > 0);
    h.s.age = 2500;
    h.shutdown(c, "SENSOR_TIMEOUT");
    h.s.age = 0;
    Chamber fresh;
    h.cycle(fresh);
    h.s.ms += 2100;
    h.shutdown(fresh, "WATCHDOG");

    Chamber reboot;
    reboot.watchdogRestart();
    h.shutdown(reboot, "WATCHDOG");
    reboot.requestReset();
    h.cycle(reboot);
    assert(h.pins.heater > 0);
    Chamber light;
    light.start = 1380;
    light.duration = 120;
    h.s.minute = 59;
    h.cycle(light);
    assert(h.pins.led);
    h.s.minute = 60;
    for (int i = 0; i < 80; ++i)
        h.cycle(light);
    assert(!h.pins.led);
    int n = 0;
    light.log([&](Record r) {
        assert(r.ms == h.s.ms - (63 - n) * 500u);
        ++n;
    });
    assert(n == 64);
    JsonDocument j;
    assert(
        !deserializeJson(j, R"({"type":"tune","loop":"temp","target":37,"kp":1,"ki":1,"kd":1})"));
    assert(!configure(light, j.as<JsonObjectConst>()) && light.temperature.gains.target == 26);
    std::cout << "PID, safety, scheduler, ring and protocol passed\n";
}
