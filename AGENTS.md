# AGENTS.md — AI Agent Guide for `os-lab`

## Build & Verification Commands
- Compile all 6 C++17 / POSIX labs with strict warnings: `make all`
- Run full C++17 + POSIX shell test suite: `make test`
- Run interactive console demos for Labs 01–05: `make demo`
- Preview the 8-module Web Workbench locally: `python3 -m http.server 8775 --bind 127.0.0.1 --directory docs`

## Structure
- `labs/01_cpu_scheduler/scheduler.cpp` — FCFS, SJF, SRTF, RR, MLFQ, Linux CFS
- `labs/02_virtual_memory/vm_sim.cpp` — LRU TLB, 5 page replacement policies, Belady's Anomaly, Binary Buddy Allocator
- `labs/03_synchronization_deadlock/sync_deadlock.cpp` — `std::thread` Producer-Consumer, Dining Philosophers, Banker's safety, Wait-For cycle detection
- `labs/04_filesystem_journal/mini_fs.cpp` — Inode filesystem (direct + single-indirect blocks) + WAL crash recovery + `fsck()`
- `labs/05_disk_io_scheduler/disk_sched.cpp` — FCFS, SSTF, SCAN, C-SCAN, LOOK, C-LOOK
- `labs/06_mini_unix_shell/msh.cpp` — POSIX shell (`fork`, `execvp`, `waitpid`, `pipe`, `dup2`, `<`/`>`/`>>`)
- `docs/` — Zero-dependency GitHub Pages interactive visual OS workbench (`index.html`, `styles.css`, `app.js`)
