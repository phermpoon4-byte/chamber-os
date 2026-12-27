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
