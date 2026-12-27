#ifndef ARDUINO
#include "protocol.hpp"

struct Pipe : Hardware {
    Chamber chamber;
    Sample input;
    Sample read() override { return input; }
    void drive(const Output &) override {} // serialized from Chamber::out

    std::string receive(const std::string &line) {
        JsonDocument j;
        if (line.size() <= 512 && !deserializeJson(j, line)) {
            if (j["type"] == "sample" && j["ms"].is<uint32_t>() && j["age"].is<uint32_t>() &&
                j["minute"].is<int>() && bounded(j["minute"], 0, 1439)) {
                input = {j["ms"], j["age"], j["minute"], j["temp"] | double(NAN),
                         j["rh"] | double(NAN), j["lux"] | double(NAN)};
                chamber.tick(*this);
                return telemetry(chamber);
            }
            if (configure(chamber, j.as<JsonObjectConst>()))
                return {};
        }
        return errorLine;
    }
};

#ifdef __wasm__
// Each browser instance has a private controller. One null-terminated JSON
// message per call, using the same 512-byte limit as the native pipe.
extern "C" char *inbox() {
    static char buffer[513];
    return buffer;
}
extern "C" const char *exchangeLine() {
    static Pipe pipe;
    static std::string reply;
    reply = pipe.receive(inbox());
    return reply.c_str();
}
#else
#include <iostream>
int main() {
    Pipe pipe;
    std::string line;
    while (std::getline(std::cin, line)) {
        auto reply = pipe.receive(line);
        if (!reply.empty())
            std::cout << reply << std::endl;
    }
}
#endif
#endif
