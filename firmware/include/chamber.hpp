#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>

struct Sample {
    uint32_t ms = 0, age = 0;
    int minute = 720;
    double temp = NAN, rh = NAN, lux = NAN;
};
struct Output {
    double heater = 0, fan = 0, mist = 0;
    bool led = false;
};
struct Hardware {
    virtual Sample read() = 0;
    virtual void drive(const Output &) = 0;
    virtual ~Hardware() = default;
};
struct Gains {
    double target, kp, ki, kd;
};

class PID {
    double low, integral = 0, last = NAN, output = 0;
    bool tracking = false;

  public:
    Gains gains;
    PID(Gains g, double minimum) : low(minimum), gains(g) {}
    void tune(Gains g) {
        if (g.kp != gains.kp || g.ki != gains.ki || g.kd != gains.kd)
            tracking = std::isfinite(last);
        gains = g;
    }
    void clear() {
        last = NAN;
        integral = output = 0;
        tracking = false;
    }
    double step(double measurement, double dt) {
        const double error = gains.target - measurement;
        const double slope = std::isfinite(last) ? (measurement - last) / dt : 0;
        const double pd = gains.kp * error - gains.kd * slope;
        last = measurement;
        if (tracking) {
            // Match the previous actuator value exactly for the transfer tick.
            integral = output - pd;
            tracking = false;
            return output;
        }
        const double delta = gains.ki * error * dt;
        const double candidate = pd + integral + delta;
        if (!((candidate > 100 && delta > 0) || (candidate < low && delta < 0)))
            integral += delta;
        output = std::clamp(pd + integral, low, 100.0);
        return output;
    }
};

struct Record {
    uint32_t ms;
    double temp, rh, heater;
    const char *state;
};
class Chamber {
    unsigned invalid = 0;
    bool latched = false, started = false, resetRequested = false;
    size_t head = 0, count = 0;
    std::array<Record, 64> ring{};

  public:
    PID temperature{{26, 21, 0.09, 4}, -100}, humidity{{65, 16, 0.14, 1}, 0};
    int start = 360, duration = 960;
    Sample reading;
    Output out;
    const char *state = "SENSOR_WARNING", *reason = "SENSOR_INVALID";
    void watchdogRestart() {
        latched = true;
        reason = "WATCHDOG";
    }
    void requestReset() { resetRequested = true; }
    template <class F> void log(F emit) const {
        for (size_t i = 0; i < count; ++i)
            emit(ring[(head + ring.size() - count + i) % ring.size()]);
    }
    void tick(Hardware &hw) {
        const auto s = hw.read();
        const uint32_t elapsed = started ? s.ms - reading.ms : 500;
        started = true;
        reading = s;
        const bool valid = std::isfinite(s.temp) && s.temp >= -40 && std::isfinite(s.rh) &&
                           s.rh >= 0 && s.rh <= 100 && std::isfinite(s.lux) && s.lux >= 0;
        invalid = valid ? 0 : std::min(5u, invalid + 1);
        const char *trip = s.temp >= 40                      ? "OVER_TEMPERATURE"
                           : elapsed >= 2500 || elapsed == 0 ? "WATCHDOG"
                           : s.age >= 2500                   ? "SENSOR_TIMEOUT"
                           : invalid >= 5                    ? "SENSOR_INVALID"
                                                             : nullptr;
        if (trip) {
            if (!latched || s.temp >= 40)
                reason = trip;
            latched = true;
        } else if (resetRequested && valid && s.temp < 35) {
            latched = false;
        }
        resetRequested = false;
        if (latched || !valid) {
            state = latched ? "EMERGENCY_SHUTDOWN" : "SENSOR_WARNING";
            if (!latched)
                reason = "SENSOR_INVALID";
            out = {};
            out.fan = latched ? 100 : 0;
            hw.drive(out);
            temperature.clear();
            humidity.clear();
        } else {
            state = "RUNNING";
            reason = "";
            double power = temperature.step(s.temp, elapsed / 1000.);
            out = {std::max(0., power), std::max(0., -power), humidity.step(s.rh, elapsed / 1000.),
                   (s.minute + 1440 - start) % 1440 < duration};
            hw.drive(out);
        }
        ring[head] = {s.ms, s.temp, s.rh, out.heater, state};
        head = (head + 1) % ring.size();
        count = std::min(count + 1, ring.size());
    }
};
