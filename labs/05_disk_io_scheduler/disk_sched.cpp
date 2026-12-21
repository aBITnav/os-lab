// Lab 05: Disk Head I/O Scheduling Engine (C++17)
// Compares all 6 classic storage arm scheduling policies:
//   FCFS, SSTF, SCAN (Elevator), C-SCAN, LOOK, C-LOOK

#include <algorithm>
#include <cassert>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <limits>
#include <string>
#include <vector>

struct DiskResult {
    std::string policy;
    std::vector<int> path;
    int total_seek = 0;
};

static DiskResult eval_path(const std::string& policy, int start_head, const std::vector<int>& order) {
    DiskResult res{policy, {start_head}, 0};
    int cur = start_head;
    for (int cyl : order) {
        res.total_seek += std::abs(cyl - cur);
        res.path.push_back(cyl);
        cur = cyl;
    }
    return res;
}

static DiskResult run_fcfs(int head, const std::vector<int>& reqs) {
    return eval_path("FCFS", head, reqs);
}

static DiskResult run_sstf(int head, const std::vector<int>& reqs) {
    std::vector<bool> used(reqs.size(), false);
    std::vector<int> order;
    int cur = head;
    for (size_t k = 0; k < reqs.size(); ++k) {
        int best = -1, best_d = std::numeric_limits<int>::max();
        for (size_t i = 0; i < reqs.size(); ++i) {
            if (!used[i] && std::abs(reqs[i] - cur) < best_d) {
                best_d = std::abs(reqs[i] - cur);
                best = static_cast<int>(i);
            }
        }
        used[best] = true;
        cur = reqs[best];
        order.push_back(cur);
    }
    return eval_path("SSTF", head, order);
}

static DiskResult run_elevator(const std::string& mode, int head, const std::vector<int>& reqs, int max_cyl = 199) {
    std::vector<int> left, right;
    for (int r : reqs) {
        if (r < head) left.push_back(r);
        else right.push_back(r);
    }
    std::sort(left.begin(), left.end());
    std::sort(right.begin(), right.end());

    std::vector<int> order;
    if (mode == "SCAN") {
        for (int r : right) order.push_back(r);
        if (!left.empty()) {
            if (order.empty() || order.back() != max_cyl) order.push_back(max_cyl);
            for (auto it = left.rbegin(); it != left.rend(); ++it) order.push_back(*it);
        }
    } else if (mode == "C-SCAN") {
        for (int r : right) order.push_back(r);
        if (!left.empty()) {
            if (order.empty() || order.back() != max_cyl) order.push_back(max_cyl);
            order.push_back(0);
            for (int r : left) order.push_back(r);
        }
    } else if (mode == "LOOK") {
        for (int r : right) order.push_back(r);
        for (auto it = left.rbegin(); it != left.rend(); ++it) order.push_back(*it);
    } else { // C-LOOK
        for (int r : right) order.push_back(r);
        for (int r : left) order.push_back(r);
    }
    return eval_path(mode, head, order);
}

static void run_tests() {
    std::vector<int> reqs = {98, 183, 37, 122, 14, 124, 65, 67};
    int head = 53;
    auto fcfs  = run_fcfs(head, reqs);
    auto sstf  = run_sstf(head, reqs);
    auto scan  = run_elevator("SCAN", head, reqs, 199);
    auto cscan = run_elevator("C-SCAN", head, reqs, 199);
    auto look  = run_elevator("LOOK", head, reqs, 199);
    auto clook = run_elevator("C-LOOK", head, reqs, 199);

    assert(fcfs.total_seek == 640);
    assert(sstf.total_seek == 236);
    assert(look.total_seek <= scan.total_seek);
    assert(clook.total_seek <= cscan.total_seek);
    assert(sstf.total_seek < fcfs.total_seek);
    std::cout << "[PASS] Lab 05 Disk I/O Schedulers (FCFS=640, SSTF=236, SCAN/C-SCAN/LOOK/C-LOOK) verified.\n";
}

int main(int argc, char** argv) {
    if (argc > 1 && std::string(argv[1]) == "--test") {
        run_tests();
        return 0;
    }
    std::vector<int> reqs = {98, 183, 37, 122, 14, 124, 65, 67};
    int head = 53;
    std::vector<DiskResult> all = {
        run_fcfs(head, reqs),
        run_sstf(head, reqs),
        run_elevator("SCAN", head, reqs, 199),
        run_elevator("C-SCAN", head, reqs, 199),
        run_elevator("LOOK", head, reqs, 199),
        run_elevator("C-LOOK", head, reqs, 199),
    };
    std::cout << "Disk Queue (start head=" << head << ", cylinders 0..199):\n";
    for (const auto& r : all) {
        std::cout << "  " << std::left << std::setw(8) << r.policy
                  << " Total Seek = " << std::setw(4) << r.total_seek << " cylinders\n";
    }
    return 0;
}
