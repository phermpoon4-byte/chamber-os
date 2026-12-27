#pragma once
#include "chamber.hpp"
#include "ArduinoJson.h"
#include <string>

inline bool bounded(JsonVariantConst v, double lo, double hi) {
    return v.is<double>() && v.as<double>() >= lo && v.as<double>() <= hi;
}
inline bool configure(Chamber &c, JsonObjectConst j) {
    if (j["type"] == "reset") {
        c.requestReset();
        return true;
    }
    if (j["type"] == "schedule" && j["start"].is<int>() && j["duration"].is<int>() &&
        bounded(j["start"], 0, 1439) && bounded(j["duration"], 0, 1440)) {
        c.start = j["start"].as<int>();
        c.duration = j["duration"].as<int>();
        return true;
    }
    bool temp = j["loop"] == "temp";
    if (j["type"] != "tune" || (!temp && j["loop"] != "rh") ||
        !bounded(j["target"], temp ? 15 : 30, temp ? 35 : 95) || !bounded(j["kp"], 0, 100) ||
        !bounded(j["ki"], 0, 100) || !bounded(j["kd"], 0, 100))
        return false;
    (temp ? c.temperature : c.humidity).tune({j["target"], j["kp"], j["ki"], j["kd"]});
    return true;
}
inline void writeGains(JsonObject j, Gains g) {
    j["target"] = g.target;
    j["kp"] = g.kp;
    j["ki"] = g.ki;
    j["kd"] = g.kd;
}
inline std::string encode(const JsonDocument &j) {
    std::string line;
    serializeJson(j, line);
    return line;
}
inline std::string telemetry(const Chamber &c) {
    JsonDocument j;
    const auto &s = c.reading;
    j["type"] = "telemetry";
    j["ms"] = s.ms;
    j["minute"] = s.minute;
    j["temp"] = s.temp;
    j["rh"] = s.rh;
    j["lux"] = s.lux;
    j["state"] = c.state;
    j["reason"] = c.reason;
    j["heater"] = c.out.heater;
    j["fan"] = c.out.fan;
    j["mist"] = c.out.mist;
    j["led"] = c.out.led;
    auto config = j["config"].to<JsonObject>();
    writeGains(config["temp"].to<JsonObject>(), c.temperature.gains);
    writeGains(config["rh"].to<JsonObject>(), c.humidity.gains);
    config["start"] = c.start;
    config["duration"] = c.duration;
    return encode(j);
}
constexpr auto errorLine = R"({"type":"error","message":"Invalid command"})";
