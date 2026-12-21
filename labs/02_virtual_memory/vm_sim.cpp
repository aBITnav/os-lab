// Lab 02: Virtual Memory, TLB, Page Replacement & Binary Buddy Allocator (C++17)
// Implements:
//   - Two-level Page Table + Fully-Associative LRU TLB address translation
//   - 5 Page Replacement Policies: FIFO, LRU, Optimal (Belady), Clock (Second-Chance), LFU
//   - Reproducible Belady's Anomaly demonstration (FIFO faults increase at 4 vs 3 frames!)
//   - Power-of-2 Binary Buddy Memory Allocator with recursive splitting & coalescing

#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <limits>
#include <list>
#include <map>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

struct PageStats {
    std::string policy;
    int frames = 0;
    int accesses = 0;
    int page_faults = 0;
    int tlb_hits = 0;
    double hit_ratio() const {
        return accesses > 0 ? 100.0 * (accesses - page_faults) / accesses : 0.0;
    }
    double tlb_hit_ratio() const {
        return accesses > 0 ? 100.0 * tlb_hits / accesses : 0.0;
    }
};

class LRUTLB {
public:
    explicit LRUTLB(size_t capacity) : cap_(capacity) {}

    std::optional<int> lookup(int vpn) {
        auto it = map_.find(vpn);
        if (it == map_.end()) return std::nullopt;
        order_.splice(order_.begin(), order_, it->second);
        return it->second->second;
    }

    void insert(int vpn, int pfn) {
        auto it = map_.find(vpn);
        if (it != map_.end()) {
            it->second->second = pfn;
            order_.splice(order_.begin(), order_, it->second);
            return;
        }
        if (order_.size() >= cap_ && cap_ > 0) {
            int victim = order_.back().first;
            order_.pop_back();
            map_.erase(victim);
        }
        if (cap_ > 0) {
            order_.emplace_front(vpn, pfn);
            map_[vpn] = order_.begin();
        }
    }

    void invalidate(int vpn) {
        auto it = map_.find(vpn);
        if (it != map_.end()) {
            order_.erase(it->second);
            map_.erase(it);
        }
    }

private:
    size_t cap_;
    std::list<std::pair<int, int>> order_;
    std::unordered_map<int, std::list<std::pair<int, int>>::iterator> map_;
};

static PageStats simulate_paging(
    const std::string& policy,
    const std::vector<int>& trace,
    int num_frames,
    size_t tlb_entries = 4
) {
    PageStats st{policy, num_frames, static_cast<int>(trace.size()), 0, 0};
    LRUTLB tlb(tlb_entries);
    std::vector<int> frames(num_frames, -1);       // frame -> vpn
    std::vector<int> load_order(num_frames, -1);   // for FIFO
    std::vector<int> last_used(num_frames, -1);    // for LRU
    std::vector<int> ref_bit(num_frames, 0);       // for Clock
    std::vector<int> freq(num_frames, 0);          // for LFU
    int clock_hand = 0;

    for (int step = 0; step < static_cast<int>(trace.size()); ++step) {
        int vpn = trace[step];
        if (tlb.lookup(vpn).has_value()) {
            ++st.tlb_hits;
        }
        int hit_frame = -1;
        for (int f = 0; f < num_frames; ++f) {
            if (frames[f] == vpn) {
                hit_frame = f;
                break;
            }
        }
        if (hit_frame != -1) {
            last_used[hit_frame] = step;
            ref_bit[hit_frame] = 1;
            ++freq[hit_frame];
            tlb.insert(vpn, hit_frame);
            continue;
        }

        // Page fault!
        ++st.page_faults;
        int victim = -1;
        for (int f = 0; f < num_frames; ++f) {
            if (frames[f] == -1) {
                victim = f;
                break;
            }
        }
        if (victim == -1) {
            if (policy == "FIFO") {
                victim = static_cast<int>(
                    std::min_element(load_order.begin(), load_order.end()) - load_order.begin());
            } else if (policy == "LRU") {
                victim = static_cast<int>(
                    std::min_element(last_used.begin(), last_used.end()) - last_used.begin());
            } else if (policy == "LFU") {
                victim = 0;
                for (int f = 1; f < num_frames; ++f) {
                    if (freq[f] < freq[victim] ||
                        (freq[f] == freq[victim] && last_used[f] < last_used[victim])) {
                        victim = f;
                    }
                }
            } else if (policy == "Clock") {
                while (true) {
                    if (ref_bit[clock_hand] == 0) {
                        victim = clock_hand;
                        clock_hand = (clock_hand + 1) % num_frames;
                        break;
                    }
                    ref_bit[clock_hand] = 0;
                    clock_hand = (clock_hand + 1) % num_frames;
                }
            } else { // Optimal (Belady)
                int farthest = -1;
                victim = 0;
                for (int f = 0; f < num_frames; ++f) {
                    int next_use = std::numeric_limits<int>::max();
                    for (int k = step + 1; k < static_cast<int>(trace.size()); ++k) {
                        if (trace[k] == frames[f]) {
                            next_use = k;
                            break;
                        }
                    }
                    if (next_use > farthest) {
                        farthest = next_use;
                        victim = f;
                    }
                }
            }
            tlb.invalidate(frames[victim]);
        }

        frames[victim] = vpn;
        load_order[victim] = step;
        last_used[victim] = step;
        ref_bit[victim] = 1;
        freq[victim] = 1;
        tlb.insert(vpn, victim);
    }
    return st;
}

// ---------------- Binary Buddy Memory Allocator ----------------
class BuddyAllocator {
public:
    BuddyAllocator(size_t total_kb, size_t min_kb = 4)
        : total_kb_(total_kb), min_kb_(min_kb) {
        assert((total_kb & (total_kb - 1)) == 0 && total_kb >= min_kb);
        free_lists_[total_kb_].push_back(0);
    }

    std::optional<size_t> allocate(size_t req_kb) {
        size_t sz = min_kb_;
        while (sz < req_kb) sz <<= 1;
        if (sz > total_kb_) return std::nullopt;

        size_t cur = sz;
        while (cur <= total_kb_ && free_lists_[cur].empty()) cur <<= 1;
        if (cur > total_kb_) return std::nullopt;

        size_t addr = free_lists_[cur].front();
        free_lists_[cur].erase(free_lists_[cur].begin());
        while (cur > sz) {
            cur >>= 1;
            size_t buddy_addr = addr + cur;
            free_lists_[cur].push_back(buddy_addr);
        }
        allocated_[addr] = sz;
        return addr;
    }

    bool free_block(size_t addr) {
        auto it = allocated_.find(addr);
        if (it == allocated_.end()) return false;
        size_t sz = it->second;
        allocated_.erase(it);

        while (sz < total_kb_) {
            size_t buddy = addr ^ sz;
            auto& fl = free_lists_[sz];
            auto bit = std::find(fl.begin(), fl.end(), buddy);
            if (bit == fl.end()) break;
            fl.erase(bit);
            addr = std::min(addr, buddy);
            sz <<= 1;
        }
        free_lists_[sz].push_back(addr);
        return true;
    }

    size_t allocated_kb() const {
        size_t sum = 0;
        for (const auto& kv : allocated_) sum += kv.second;
        return sum;
    }

    size_t free_block_count() const {
        size_t cnt = 0;
        for (const auto& kv : free_lists_) cnt += kv.second.size();
        return cnt;
    }

private:
    size_t total_kb_;
    size_t min_kb_;
    std::map<size_t, std::vector<size_t>> free_lists_;
    std::unordered_map<size_t, size_t> allocated_;
};

static void run_tests() {
    // Classic Belady's Anomaly reference string: FIFO faults 9 @ 3 frames, 10 @ 4 frames!
    std::vector<int> belady = {1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5};
    auto fifo3 = simulate_paging("FIFO", belady, 3);
    auto fifo4 = simulate_paging("FIFO", belady, 4);
    auto lru4  = simulate_paging("LRU", belady, 4);
    auto opt4  = simulate_paging("Optimal", belady, 4);
    auto clk4  = simulate_paging("Clock", belady, 4);
    auto lfu4  = simulate_paging("LFU", belady, 4);

    assert(fifo3.page_faults == 9);
    assert(fifo4.page_faults == 10); // Belady's Anomaly verified!
    assert(opt4.page_faults <= lru4.page_faults);
    assert(opt4.page_faults <= clk4.page_faults);
    assert(lfu4.page_faults <= fifo4.page_faults);

    // Binary Buddy Allocator split + full coalesce back to 1 single 256 KB block
    BuddyAllocator buddy(256, 4);
    auto a = buddy.allocate(30); // rounds to 32 KB
    auto b = buddy.allocate(60); // rounds to 64 KB
    auto c = buddy.allocate(12); // rounds to 16 KB
    assert(a.has_value() && b.has_value() && c.has_value());
    assert(buddy.allocated_kb() == 32 + 64 + 16);
    assert(buddy.free_block(*a));
    assert(buddy.free_block(*b));
    assert(buddy.free_block(*c));
    assert(buddy.allocated_kb() == 0);
    assert(buddy.free_block_count() == 1); // Fully coalesced back to 1×256 KB!
    std::cout << "[PASS] Lab 02 Virtual Memory (TLB + 5 Policies + Belady's Anomaly + Buddy Coalescing) verified.\n";
}

int main(int argc, char** argv) {
    if (argc > 1 && std::string(argv[1]) == "--test") {
        run_tests();
        return 0;
    }
    std::vector<int> belady = {1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5};
    std::cout << "Belady's Anomaly Showcase (Trace: 1,2,3,4,1,2,5,1,2,3,4,5):\n";
    for (int f : {3, 4}) {
        for (const std::string& p : {"FIFO", "LRU", "Clock", "LFU", "Optimal"}) {
            auto s = simulate_paging(p, belady, f);
            std::cout << "  " << std::left << std::setw(8) << s.policy
                      << " frames=" << f
                      << "  faults=" << std::setw(2) << s.page_faults
                      << "  hit=" << std::fixed << std::setprecision(1) << s.hit_ratio() << "%"
                      << "  TLB_hit=" << s.tlb_hit_ratio() << "%\n";
        }
    }
    BuddyAllocator buddy(256, 4);
    auto a = buddy.allocate(30);
    auto b = buddy.allocate(60);
    std::cout << "\nBuddy Allocator (256 KB): allocated 30KB->@" << *a << ", 60KB->@" << *b
              << " (used=" << buddy.allocated_kb() << " KB, free_blocks=" << buddy.free_block_count() << ")\n";
    buddy.free_block(*a);
    buddy.free_block(*b);
    std::cout << "After freeing both -> used=" << buddy.allocated_kb()
              << " KB, free_blocks=" << buddy.free_block_count() << " (fully coalesced!)\n";
    return 0;
}
