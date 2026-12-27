CXXFLAGS = -std=c++17 -O2 -Wall -Wextra -Werror -Iinclude
HEADERS = $(wildcard include/*.h*)
.PHONY: all test
all: build/controller
build/controller: src/native.cpp $(HEADERS)
	mkdir -p build
	$(CXX) $(CXXFLAGS) $< -o $@
build/tests: tests/main.cpp $(HEADERS)
	mkdir -p build
	$(CXX) $(CXXFLAGS) $< -o $@
test: build/tests
	./build/tests

WASI_SDK_PATH ?= /opt/wasi-sdk
build/controller.wasm: src/native.cpp $(HEADERS)
	mkdir -p build
	"$(WASI_SDK_PATH)/bin/clang++" $(CXXFLAGS) -Oz -fno-exceptions -fno-rtti \
		-mexec-model=reactor -Wl,--export=inbox,--export=exchangeLine,--strip-all $< -o $@
