// Lab 01: Operating System CPU Scheduler Engine (C++17)
// Implements 6 classic & modern kernel scheduling policies:
//   1. FCFS   (First-Come, First-Served)
//   2. SJF    (Shortest Job First — non-preemptive)
//   3. SRTF   (Shortest Remaining Time First — preemptive SJF)
//   4. RR     (Round-Robin with configurable time quantum)
//   5. MLFQ   (3-Level Multi-Level Feedback Queue with periodic priority boost)
//   6. CFS    (Linux Completely Fair Scheduler using nice-weighted vruntime)

#include <algorithm>
#include <cassert>
#include <cmath>
#include <deque>
#include <iomanip>
#include <iostream>
#include <limits>
#include <map>
#include <numeric>
#include <string>
#include <vector>

struct Process {
    std::string pid;
    int arrival = 0;
    int burst = 1;
    int priority = 1; // lower = higher priority
    int nice = 0;     // Linux CFS nice value (-20..19)
};

struct GanttSlice {
    std::string pid;
    int start;
    int end;
};

struct ScheduleMetrics {
    std::string policy;
    std::vector<GanttSlice> gantt;
    double avg_waiting = 0.0;
    double avg_turnaround = 0.0;
    double avg_response = 0.0;
    double cpu_utilization = 0.0;
    double throughput = 0.0;
    int context_switches = 0;
    int makespan = 0;
};

static void append_slice(std::vector<GanttSlice>& g, const std::string& pid, int t) {
    if (!g.empty() && g.back().pid == pid && g.back().end == t) {
        g.back().end = t + 1;
    } else {
        g.push_back({pid, t, t + 1});
    }
}

static ScheduleMetrics finalize_metrics(
    const std::string& policy,
    const std::vector<Process>& procs,
    const std::vector<GanttSlice>& gantt,
    const std::vector<int>& first_start,
    const std::vector<int>& finish_time
) {
    ScheduleMetrics m;
    m.policy = policy;
    m.gantt = gantt;
    const int n = static_cast<int>(procs.size());
    double sum_wait = 0.0, sum_tat = 0.0, sum_resp = 0.0;
    int busy = 0;
    int min_t = std::numeric_limits<int>::max();
    int max_t = 0;
    for (int i = 0; i < n; ++i) {
        int tat = finish_time[i] - procs[i].arrival;
        int wait = tat - procs[i].burst;
        int resp = first_start[i] - procs[i].arrival;
        sum_tat += tat;
        sum_wait += wait;
        sum_resp += resp;
        min_t = std::min(min_t, procs[i].arrival);
        max_t = std::max(max_t, finish_time[i]);
    }
    for (const auto& s : gantt) {
        if (s.pid != "IDLE") busy += (s.end - s.start);
    }
    int switches = 0;
    std::string prev;
    for (const auto& s : gantt) {
        if (s.pid == "IDLE") continue;
        if (!prev.empty() && prev != s.pid) ++switches;
        prev = s.pid;
    }
    m.makespan = std::max(1, max_t - std::min(0, min_t));
    m.avg_waiting = sum_wait / n;
    m.avg_turnaround = sum_tat / n;
    m.avg_response = sum_resp / n;
    m.cpu_utilization = 100.0 * static_cast<double>(busy) / static_cast<double>(std::max(1, max_t));
    m.throughput = static_cast<double>(n) / static_cast<double>(std::max(1, max_t));
    m.context_switches = switches;
    return m;
}

static ScheduleMetrics run_fcfs(const std::vector<Process>& procs) {
    const int n = static_cast<int>(procs.size());
    std::vector<int> order(n);
    std::iota(order.begin(), order.end(), 0);
    std::stable_sort(order.begin(), order.end(), [&](int a, int b) {
        return procs[a].arrival < procs[b].arrival;
    });
    std::vector<GanttSlice> gantt;
    std::vector<int> first_start(n, -1), finish(n, 0);
    int t = 0;
    for (int idx : order) {
        if (t < procs[idx].arrival) {
            gantt.push_back({"IDLE", t, procs[idx].arrival});
            t = procs[idx].arrival;
        }
        first_start[idx] = t;
        gantt.push_back({procs[idx].pid, t, t + procs[idx].burst});
        t += procs[idx].burst;
        finish[idx] = t;
    }
    return finalize_metrics("FCFS", procs, gantt, first_start, finish);
}

static ScheduleMetrics run_sjf(const std::vector<Process>& procs) {
    const int n = static_cast<int>(procs.size());
    std::vector<bool> done(n, false);
    std::vector<int> first_start(n, -1), finish(n, 0);
    std::vector<GanttSlice> gantt;
    int t = 0, completed = 0;
    while (completed < n) {
        int best = -1;
        for (int i = 0; i < n; ++i) {
            if (!done[i] && procs[i].arrival <= t) {
                if (best == -1 || procs[i].burst < procs[best].burst ||
                    (procs[i].burst == procs[best].burst && procs[i].arrival < procs[best].arrival)) {
                    best = i;
                }
            }
        }
        if (best == -1) {
            append_slice(gantt, "IDLE", t++);
            continue;
        }
        first_start[best] = t;
        gantt.push_back({procs[best].pid, t, t + procs[best].burst});
        t += procs[best].burst;
        finish[best] = t;
        done[best] = true;
        ++completed;
    }
    return finalize_metrics("SJF (Non-Preemptive)", procs, gantt, first_start, finish);
}

static ScheduleMetrics run_srtf(const std::vector<Process>& procs) {
    const int n = static_cast<int>(procs.size());
    std::vector<int> rem(n), first_start(n, -1), finish(n, 0);
    for (int i = 0; i < n; ++i) rem[i] = procs[i].burst;
    std::vector<GanttSlice> gantt;
    int t = 0, completed = 0;
    while (completed < n) {
        int best = -1;
        for (int i = 0; i < n; ++i) {
            if (rem[i] > 0 && procs[i].arrival <= t) {
                if (best == -1 || rem[i] < rem[best]) best = i;
            }
        }
        if (best == -1) {
            append_slice(gantt, "IDLE", t++);
            continue;
        }
        if (first_start[best] == -1) first_start[best] = t;
        append_slice(gantt, procs[best].pid, t);
        --rem[best];
        ++t;
        if (rem[best] == 0) {
            finish[best] = t;
            ++completed;
        }
    }
    return finalize_metrics("SRTF (Preemptive SJF)", procs, gantt, first_start, finish);
}

static ScheduleMetrics run_rr(const std::vector<Process>& procs, int quantum = 3) {
    const int n = static_cast<int>(procs.size());
    std::vector<int> rem(n), first_start(n, -1), finish(n, 0);
    std::vector<bool> enqueued(n, false);
    for (int i = 0; i < n; ++i) rem[i] = procs[i].burst;
    std::deque<int> q;
    std::vector<GanttSlice> gantt;
    int t = 0, completed = 0;

    auto admit = [&](int now) {
        for (int i = 0; i < n; ++i) {
            if (!enqueued[i] && procs[i].arrival <= now) {
                q.push_back(i);
                enqueued[i] = true;
            }
        }
    };

    admit(0);
    while (completed < n) {
        if (q.empty()) {
            append_slice(gantt, "IDLE", t++);
            admit(t);
            continue;
        }
        int cur = q.front();
        q.pop_front();
        if (first_start[cur] == -1) first_start[cur] = t;
        int run = std::min(quantum, rem[cur]);
        for (int k = 0; k < run; ++k) {
            append_slice(gantt, procs[cur].pid, t);
            ++t;
            admit(t);
        }
        rem[cur] -= run;
        if (rem[cur] == 0) {
            finish[cur] = t;
            ++completed;
        } else {
            q.push_back(cur);
        }
    }
    return finalize_metrics("Round-Robin (q=" + std::to_string(quantum) + ")", procs, gantt, first_start, finish);
}

static ScheduleMetrics run_mlfq(const std::vector<Process>& procs, int boost_interval = 14) {
    const int n = static_cast<int>(procs.size());
    const int quanta[3] = {2, 4, 8};
    std::vector<int> rem(n), first_start(n, -1), finish(n, 0), level(n, 0);
    std::vector<bool> admitted(n, false);
    for (int i = 0; i < n; ++i) rem[i] = procs[i].burst;
    std::deque<int> queues[3];
    std::vector<GanttSlice> gantt;
    int t = 0, completed = 0, since_boost = 0;

    auto admit = [&](int now) {
        for (int i = 0; i < n; ++i) {
            if (!admitted[i] && procs[i].arrival <= now) {
                admitted[i] = true;
                level[i] = 0;
                queues[0].push_back(i);
            }
        }
    };

    admit(0);
    while (completed < n) {
        if (since_boost >= boost_interval) {
            for (int lv = 1; lv < 3; ++lv) {
                while (!queues[lv].empty()) {
                    int p = queues[lv].front();
                    queues[lv].pop_front();
                    level[p] = 0;
                    queues[0].push_back(p);
                }
            }
            since_boost = 0;
        }
        int picked_lv = -1;
        for (int lv = 0; lv < 3; ++lv) {
            if (!queues[lv].empty()) {
                picked_lv = lv;
                break;
            }
        }
        if (picked_lv == -1) {
            append_slice(gantt, "IDLE", t++);
            ++since_boost;
            admit(t);
            continue;
        }
        int cur = queues[picked_lv].front();
        queues[picked_lv].pop_front();
        if (first_start[cur] == -1) first_start[cur] = t;
        int slice = std::min(quanta[picked_lv], rem[cur]);
        for (int k = 0; k < slice; ++k) {
            append_slice(gantt, procs[cur].pid, t);
            ++t;
            ++since_boost;
            admit(t);
            // Preempt lower queue if a brand-new high-priority job arrives
            if (picked_lv > 0 && !queues[0].empty()) {
                rem[cur] -= (k + 1);
                if (rem[cur] > 0) queues[picked_lv].push_front(cur);
                else { finish[cur] = t; ++completed; }
                slice = -1;
                break;
            }
        }
        if (slice != -1) {
            rem[cur] -= slice;
            if (rem[cur] == 0) {
                finish[cur] = t;
                ++completed;
            } else {
                int next_lv = std::min(2, picked_lv + 1);
                level[cur] = next_lv;
                queues[next_lv].push_back(cur);
            }
        }
    }
    return finalize_metrics("MLFQ (3-Level + Boost)", procs, gantt, first_start, finish);
}

static ScheduleMetrics run_cfs(const std::vector<Process>& procs) {
    // Linux CFS: pick runnable task with minimum vruntime; vruntime += delta * (1024 / weight)
    // weight(nice) = 1024 / (1.25 ^ nice)
    const int n = static_cast<int>(procs.size());
    std::vector<int> rem(n), first_start(n, -1), finish(n, 0);
    std::vector<double> vruntime(n, 0.0), weight(n, 1024.0);
    std::vector<bool> joined(n, false);
    for (int i = 0; i < n; ++i) {
        rem[i] = procs[i].burst;
        weight[i] = 1024.0 / std::pow(1.25, static_cast<double>(procs[i].nice));
    }
    std::vector<GanttSlice> gantt;
    int t = 0, completed = 0;

    while (completed < n) {
        double min_v = std::numeric_limits<double>::max();
        for (int i = 0; i < n; ++i) {
            if (joined[i] && rem[i] > 0) min_v = std::min(min_v, vruntime[i]);
        }
        if (min_v == std::numeric_limits<double>::max()) min_v = 0.0;
        for (int i = 0; i < n; ++i) {
            if (!joined[i] && procs[i].arrival <= t) {
                joined[i] = true;
                vruntime[i] = min_v; // Prevent newly arriving tasks from starving existing tasks
            }
        }
        int best = -1;
        for (int i = 0; i < n; ++i) {
            if (joined[i] && rem[i] > 0) {
                if (best == -1 || vruntime[i] < vruntime[best]) best = i;
            }
        }
        if (best == -1) {
            append_slice(gantt, "IDLE", t++);
            continue;
        }
        if (first_start[best] == -1) first_start[best] = t;
        append_slice(gantt, procs[best].pid, t);
        vruntime[best] += 1.0 * (1024.0 / weight[best]);
        --rem[best];
        ++t;
        if (rem[best] == 0) {
            finish[best] = t;
            ++completed;
        }
    }
    return finalize_metrics("Linux CFS (vruntime)", procs, gantt, first_start, finish);
}

static void print_table(const std::vector<ScheduleMetrics>& results) {
    std::cout << std::left << std::setw(26) << "Scheduler Policy"
              << std::right << std::setw(10) << "Avg Wait"
              << std::setw(10) << "Avg TAT"
              << std::setw(10) << "Avg Resp"
              << std::setw(10) << "CPU Util"
              << std::setw(10) << "Ctx Sw" << "\n";
    std::cout << std::string(76, '-') << "\n";
    for (const auto& r : results) {
        std::cout << std::left << std::setw(26) << r.policy
                  << std::right << std::fixed << std::setprecision(2)
                  << std::setw(10) << r.avg_waiting
                  << std::setw(10) << r.avg_turnaround
                  << std::setw(10) << r.avg_response
                  << std::setw(9) << r.cpu_utilization << "%"
                  << std::setw(10) << r.context_switches << "\n";
    }
    std::cout << "\nSample Gantt (SRTF):\n  ";
    for (const auto& s : results[2].gantt) {
        std::cout << "[" << s.start << ":" << s.pid << ":" << s.end << "] ";
    }
    std::cout << "\n";
}

static void run_tests() {
    std::vector<Process> sample = {
        {"P1", 0, 8, 2, 0},
        {"P2", 1, 4, 1, -5},
        {"P3", 2, 9, 3, 5},
        {"P4", 3, 5, 2, 0},
    };
    auto fcfs = run_fcfs(sample);
    auto sjf  = run_sjf(sample);
    auto srtf = run_srtf(sample);
    auto rr   = run_rr(sample, 3);
    auto mlfq = run_mlfq(sample, 12);
    auto cfs  = run_cfs(sample);

    // SRTF is provably optimal for average waiting / turnaround time
    assert(srtf.avg_waiting <= fcfs.avg_waiting + 1e-6);
    assert(srtf.avg_waiting <= sjf.avg_waiting + 1e-6);
    assert(srtf.avg_turnaround <= fcfs.avg_turnaround + 1e-6);
    // RR & MLFQ should provide dramatically faster response time than FCFS
    assert(rr.avg_response < fcfs.avg_response);
    assert(mlfq.avg_response < fcfs.avg_response);
    // All policies execute exact total burst = 26 ticks with 100% CPU utilization
    assert(std::abs(fcfs.cpu_utilization - 100.0) < 1e-6);
    assert(std::abs(cfs.cpu_utilization - 100.0) < 1e-6);
    std::cout << "[PASS] Lab 01 CPU Scheduler: all 6 policies (FCFS, SJF, SRTF, RR, MLFQ, Linux CFS) verified.\n";
}

int main(int argc, char** argv) {
    bool test_only = (argc > 1 && std::string(argv[1]) == "--test");
    if (test_only) {
        run_tests();
        return 0;
    }
    std::vector<Process> workload = {
        {"P1", 0, 8, 2, 0},
        {"P2", 1, 4, 1, -5},
        {"P3", 2, 9, 3, 5},
        {"P4", 3, 5, 2, 0},
        {"P5", 5, 2, 1, -2},
    };
    std::vector<ScheduleMetrics> all = {
        run_fcfs(workload),
        run_sjf(workload),
        run_srtf(workload),
        run_rr(workload, 3),
        run_mlfq(workload, 14),
        run_cfs(workload),
    };
    print_table(all);
    return 0;
}
