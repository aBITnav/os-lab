CXX ?= c++
CXXFLAGS := -std=c++17 -O2 -Wall -Wextra -Wpedantic -pthread
BUILD := build

BINS := \
	$(BUILD)/scheduler \
	$(BUILD)/vm_sim \
	$(BUILD)/sync_deadlock \
	$(BUILD)/mini_fs \
	$(BUILD)/disk_sched \
	$(BUILD)/msh

.PHONY: all test demo clean

all: $(BINS)

$(BUILD):
	mkdir -p $(BUILD)

$(BUILD)/scheduler: labs/01_cpu_scheduler/scheduler.cpp | $(BUILD)
	$(CXX) $(CXXFLAGS) $< -o $@

$(BUILD)/vm_sim: labs/02_virtual_memory/vm_sim.cpp | $(BUILD)
	$(CXX) $(CXXFLAGS) $< -o $@

$(BUILD)/sync_deadlock: labs/03_synchronization_deadlock/sync_deadlock.cpp | $(BUILD)
	$(CXX) $(CXXFLAGS) $< -o $@

$(BUILD)/mini_fs: labs/04_filesystem_journal/mini_fs.cpp | $(BUILD)
	$(CXX) $(CXXFLAGS) $< -o $@

$(BUILD)/disk_sched: labs/05_disk_io_scheduler/disk_sched.cpp | $(BUILD)
	$(CXX) $(CXXFLAGS) $< -o $@

$(BUILD)/msh: labs/06_mini_unix_shell/msh.cpp | $(BUILD)
	$(CXX) $(CXXFLAGS) $< -o $@

test: all
	bash tests/run_all_tests.sh

demo: all
	@echo "=== 01. CPU Scheduler ==="
	@$(BUILD)/scheduler --demo
	@echo "\n=== 02. Virtual Memory & Buddy Allocator ==="
	@$(BUILD)/vm_sim --demo
	@echo "\n=== 03. Concurrency & Banker's Deadlock Engine ==="
	@$(BUILD)/sync_deadlock --demo
	@echo "\n=== 04. Unix Inode Filesystem + WAL Crash Recovery ==="
	@$(BUILD)/mini_fs --demo
	@echo "\n=== 05. Disk Arm I/O Schedulers ==="
	@$(BUILD)/disk_sched --demo

clean:
	rm -rf $(BUILD)
