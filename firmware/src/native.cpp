#ifndef ARDUINO
#include "protocol.hpp"
#include <iostream>

struct Pipe : Hardware {
    Sample input;
    Sample read() override { return input; }
    void drive(const Output &) override {} // serialized from Chamber::out
};

int main() {
    Chamber c;
    Pipe pipe;
    std::string line;
    while (std::getline(std::cin, line)) {
        JsonDocument j;
        if (line.size() <= 512 && !deserializeJson(j, line)) {
            if (j["type"] == "sample" && j["ms"].is<uint32_t>() && j["age"].is<uint32_t>() &&
                j["minute"].is<int>() && bounded(j["minute"], 0, 1439)) {
                pipe.input = {j["ms"],
                              j["age"],
                              j["minute"],
                              j["temp"] | double(NAN),
                              j["rh"] | double(NAN),
                              j["lux"] | double(NAN)};
                c.tick(pipe);
                std::cout << telemetry(c) << std::endl;
                continue;
            }
            if (configure(c, j.as<JsonObjectConst>()))
                continue;
        }
        std::cout << errorLine << std::endl;
    }
}
#endif
