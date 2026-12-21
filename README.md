# OS Lab — Operating Systems Kernel Labs & Interactive Visual Workbench

<p align="center">
  <a href="https://abitnav.github.io/os-lab/">
    <img src="https://img.shields.io/badge/Launch%20Interactive%20OS%20Lab-Live%20Web%20Workbench-38bdf8?style=for-the-badge&logo=githubpages&logoColor=050811" alt="Launch Interactive OS Lab" />
  </a>
  <img src="https://img.shields.io/badge/C%2B%2B17%20%2B%20POSIX-6%20Verified%20Kernel%20Labs-34d399?style=for-the-badge&logo=cplusplus&logoColor=050811" alt="C++17 POSIX Labs" />
  <img src="https://img.shields.io/badge/Visual%20Modules-8%20Interactive%20Simulators-a78bfa?style=for-the-badge" alt="8 Visual Simulators" />
  <a href="https://github.com/aBITnav/os-lab/actions/workflows/ci.yml">
    <img src="https://github.com/aBITnav/os-lab/actions/workflows/ci.yml/badge.svg" alt="CI" />
  </a>
  <img src="https://img.shields.io/badge/License-MIT-fbbf24?style=for-the-badge" alt="MIT License" />
</p>

> **Live Interactive Visual OS Workbench:** **[https://abitnav.github.io/os-lab/](https://abitnav.github.io/os-lab/)**
>
> A hands-on **Operating Systems & Kernel Engineering Laboratory** uniting **6 warning-free C++17 / POSIX systems implementations** with an **8-module, zero-dependency 60 FPS visual workbench** inspired by *Operating Systems: Three Easy Pieces (OSTEP)* and modern Linux kernel internals.

---

## Architecture Overview

```mermaid
flowchart TB
    subgraph CPU["1. Virtualization — CPU & Memory"]
        A["CPU Schedulers<br/>FCFS · SJF · SRTF · RR · MLFQ · Linux CFS"]
        B["MMU & Virtual Memory<br/>LRU TLB · 5 Page Policies · Belady's Anomaly"]
        C["Heap Allocators<br/>Binary Buddy (XOR Coalesce) · First/Best/Worst-Fit"]
    end
    subgraph SYNC["2. Concurrency & Synchronization"]
        D["POSIX Thread Labs<br/>Producer-Consumer · Dining Philosophers"]
        E["Deadlock Engine<br/>Banker's Safety Solver · Wait-For Cycle Graph"]
    end
    subgraph IO["3. Persistence, Storage & Kernel Traps"]
        F["Unix Inode Filesystem<br/>Direct + Indirect Blocks · WAL Crash Recovery · fsck"]
        G["Disk Arm & POSIX Shell<br/>6 Seek Policies · fork/exec/pipe/dup2 · Ring 3↔0 Traps"]
    end
    CPU --> H["Automated C++17 Test Suite (make test)"]
    SYNC --> H
    IO --> H
    CPU & SYNC & IO --> I["Live 8-Tab Visual OS Lab (GitHub Pages)"]
```

---

## 6 Executable C++17 / POSIX Kernel Labs (`labs/`)

Every lab compiles cleanly with `-std=c++17 -O2 -Wall -Wextra -Wpedantic -pthread` and ships with built-in assertion tests (`--test`) and benchmark output (`--demo`):

| # | Lab Module | Source | Key Kernel & Systems Concepts |
| :-: | :--- | :--- | :--- |
| **01** | **CPU Scheduler Engine** | [`labs/01_cpu_scheduler/scheduler.cpp`](labs/01_cpu_scheduler/scheduler.cpp) | **FCFS**, **SJF**, **SRTF (optimal wait)**, **Round-Robin**, **3-Level MLFQ with priority boost**, and **Linux CFS (`vruntime` + `nice` weights)** with context-switch & response metrics. |
| **02** | **Virtual Memory, TLB & Buddy Allocator** | [`labs/02_virtual_memory/vm_sim.cpp`](labs/02_virtual_memory/vm_sim.cpp) | Fully-associative **LRU TLB**, **FIFO / LRU / Clock / LFU / Optimal (Belady)** paging, reproducible **Belady's Anomaly** (`9` faults @ 3 frames → `10` @ 4 frames), and **Binary Buddy Allocator** with $O(1)$ XOR coalescing (`addr ^ size`). |
| **03** | **POSIX Concurrency & Deadlock Engine** | [`labs/03_synchronization_deadlock/sync_deadlock.cpp`](labs/03_synchronization_deadlock/sync_deadlock.cpp) | Real multi-threaded `std::thread` **Bounded Producer-Consumer** (`mutex` + `condition_variable`), deadlock-free **5-Thread Dining Philosophers** (Dijkstra asymmetric resource hierarchy), **Banker's Safety Algorithm**, and **DFS Wait-For Cycle Detection**. |
| **04** | **Unix Inode Filesystem + WAL Journal** | [`labs/04_filesystem_journal/mini_fs.cpp`](labs/04_filesystem_journal/mini_fs.cpp) | Superblock, Inode & Data bitmaps, **4 Direct + 1 Single-Indirect pointer block**, **Write-Ahead Logging (WAL)** journal, mid-write power-cut simulation, idempotent crash replay (discarding torn uncommitted writes), and **`fsck()`** leak verifier. |
| **05** | **Disk Head I/O Schedulers** | [`labs/05_disk_io_scheduler/disk_sched.cpp`](labs/05_disk_io_scheduler/disk_sched.cpp) | Exact cylinder seek benchmarks across **FCFS (640 cyl)**, **SSTF (236 cyl)**, **SCAN (Elevator)**, **C-SCAN**, **LOOK**, and **C-LOOK**. |
| **06** | **Mini POSIX UNIX Shell (`msh`)** | [`labs/06_mini_unix_shell/msh.cpp`](labs/06_mini_unix_shell/msh.cpp) | Real POSIX shell using `fork()`, `execvp()`, `waitpid()`, multi-stage `pipe()`, `dup2()`, `<` / `>` / `>>` redirection, builtins (`cd`, `pwd`, `exit`), `SIGINT` handling, and `-c` script mode. |

---

## 8 Interactive Visual Modules Live on GitHub Pages (`docs/`)

Open **[https://abitnav.github.io/os-lab/](https://abitnav.github.io/os-lab/)** — zero external JS frameworks, 100% client-side:

1. **⚡ CPU Scheduler & Linux CFS:** Live animated Gantt chart, editable PCB table (`arrival`, `burst`, `nice`), RR quantum slider, and an all-6 policy bar-chart race.
2. **🧠 Virtual Memory & TLB Pipeline:** Step through `VA → 4-Entry LRU TLB → Page Table → Physical RAM`, compare all 5 replacement policies, and trigger **Belady's Anomaly** in 1 click.
3. **🧱 Binary Buddy & Heap Allocator:** Allocate variable blocks on a 256 KB physical map, **click any colored block to `free()` it**, and watch XOR buddy coalescing vs. First/Best/Worst-Fit fragmentation live.
4. **🔒 Concurrency Arena:** Toggle **Naive Left-First Dining Philosophers** (watch all 5 threads deadlock!) vs. **Dijkstra Resource Hierarchy** + live animated **Producer-Consumer Ring Buffer** with semaphore counters.
5. **🕸️ Deadlock RAG & Banker's Studio:** Resource Allocation Graph with cycle highlighting + step-by-step Banker's `Need ≤ Work` safety trace.
6. **💾 Unix Inode FS & WAL Crash-Recovery:** Allocate direct & single-indirect blocks on a 64-block disk grid, hit **Power Cut Mid-Write**, and run **Replay WAL & `fsck`** to recover committed transactions while discarding torn writes.
7. **💿 Disk Arm Seek & Ring-3 ↔ Ring-0 Traps:** Animated cylinder seek trajectories + interactive **x86-64 / ARM64 Privilege Boundary visualizer** (`syscall → MSR_LSTAR → Ring 0 → sysret` and `Timer IRQ → IDT → CR3 Context Switch`).
8. **🏆 Systems Interview Quiz Arena:** **24 OSTEP & kernel engineering questions** (CFS, ASID/PCID, CoW, Priority Inversion, Ordered Journaling, FTL, ABA, `io_uring`) with instant explanations & streak counter.

---

## Quick Start (Build, Test & Run Locally)

```bash
git clone https://github.com/aBITnav/os-lab.git
cd os-lab

# Compile all 6 C++17/POSIX labs (-Wall -Wextra -Wpedantic) and run the full test suite
make test

# Run formatted console benchmarks & WAL crash-recovery demo
make demo

# Launch the real POSIX Mini-Shell interactively
./build/msh
# Or run a multi-stage pipeline directly:
./build/msh -c "printf 'kernel\nscheduler\ninode\n' | sort | nl"
```

---

## Core Operating Systems Reference Cheat Sheet

| Subsystem | Fundamental Invariant / Trade-off |
| :--- | :--- |
| **Linux CFS** | `vruntime += delta_exec × (1024 / weight(nice))` — RB-tree always picks minimum `vruntime` in $O(\log N)$ for weighted fairness. |
| **TLB & Paging** | Effective Access Time $\text{EAT} = h \cdot t_{\text{TLB}} + (1 - h)(t_{\text{TLB}} + k \cdot t_{\text{RAM}})$; ASID/PCID prevents full TLB flushes on context switch. |
| **Binary Buddy** | Buddy of block `(addr, 2^k)` is `addr ^ (1 << k)` in $O(1)$, eliminating unbounded external fragmentation at the cost of power-of-2 internal rounding. |
| **Coffman Deadlock** | Deadlock requires all 4 simultaneously: *Mutual Exclusion*, *Hold & Wait*, *No Preemption*, and *Circular Wait*. Breaking any single condition prevents deadlock. |
| **WAL Crash Recovery** | Flush `[TxBegin, Writes, TxCommit]` to durable log **before** checkpointing in place; crash recovery replays committed transactions idempotently and discards uncommitted torn logs. |

---

## License

MIT License © 2026 [Abhinav Jha (`aBITnav`)](https://github.com/aBITnav)
