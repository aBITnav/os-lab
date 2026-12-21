// Lab 04: Unix Inode Filesystem with Crash-Consistent Write-Ahead Logging (WAL) Journal (C++17)
// Implements:
//   - Superblock, Inode Allocation Bitmap, Data Block Allocation Bitmap
//   - Fixed-size 64-byte blocks with 4 direct pointers + 1 single-indirect pointer block
//   - Flat root directory mapping filenames -> inode IDs
//   - Write-Ahead Log (WAL) transaction journal (TxBegin -> Data/Inode Write -> TxCommit -> Checkpoint)
//   - Crash simulation mid-write + deterministic crash recovery replay (idempotent redo) + fsck()

#include <algorithm>
#include <array>
#include <cassert>
#include <cstdint>
#include <cstring>
#include <iostream>
#include <map>
#include <optional>
#include <string>
#include <vector>

static constexpr size_t BLOCK_SIZE = 64;
static constexpr size_t NUM_BLOCKS = 64;
static constexpr size_t NUM_INODES = 16;
static constexpr size_t DIRECT_PTRS = 4;

struct Inode {
    bool used = false;
    uint32_t size = 0;
    std::array<int, DIRECT_PTRS> direct{{-1, -1, -1, -1}};
    int indirect = -1; // points to a block storing up to 16 int32 block pointers
};

struct JournalTx {
    uint64_t tx_id = 0;
    bool committed = false;
    bool checkpointed = false;
    std::string filename;
    int inode_id = -1;
    Inode new_inode;
    std::map<int, std::array<char, BLOCK_SIZE>> block_writes;
    bool is_delete = false;
};

class MiniJournalFS {
public:
    MiniJournalFS() {
        inode_bitmap_.fill(false);
        data_bitmap_.fill(false);
        for (auto& b : disk_) b.fill(0);
    }

    // Write file atomically via WAL journal; if simulate_crash_before_checkpoint is true,
    // the transaction is COMMITTED in the journal on disk, but NOT yet checkpointed to main inodes/dir!
    bool write_file(const std::string& name, const std::string& content, bool simulate_crash_before_checkpoint = false) {
        int ino = -1;
        auto it = dir_.find(name);
        if (it != dir_.end()) {
            ino = it->second;
            free_inode_blocks(ino);
        } else {
            ino = alloc_inode();
            if (ino < 0) return false;
        }

        const size_t needed = (content.size() + BLOCK_SIZE - 1) / BLOCK_SIZE;
        const size_t max_blocks = DIRECT_PTRS + (BLOCK_SIZE / sizeof(int32_t));
        if (needed > max_blocks) return false;

        std::vector<int> data_blocks;
        for (size_t i = 0; i < needed; ++i) {
            int blk = alloc_block();
            if (blk < 0) {
                for (int b : data_blocks) data_bitmap_[b] = false;
                if (it == dir_.end()) inode_bitmap_[ino] = false;
                return false;
            }
            data_blocks.push_back(blk);
        }

        int indirect_blk = -1;
        if (needed > DIRECT_PTRS) {
            indirect_blk = alloc_block();
            if (indirect_blk < 0) {
                for (int b : data_blocks) data_bitmap_[b] = false;
                if (it == dir_.end()) inode_bitmap_[ino] = false;
                return false;
            }
        }

        JournalTx tx;
        tx.tx_id = ++next_tx_id_;
        tx.filename = name;
        tx.inode_id = ino;
        tx.new_inode.used = true;
        tx.new_inode.size = static_cast<uint32_t>(content.size());
        tx.new_inode.direct.fill(-1);
        tx.new_inode.indirect = indirect_blk;

        for (size_t i = 0; i < needed; ++i) {
            std::array<char, BLOCK_SIZE> buf{};
            size_t off = i * BLOCK_SIZE;
            size_t len = std::min(BLOCK_SIZE, content.size() - off);
            std::memcpy(buf.data(), content.data() + off, len);
            tx.block_writes[data_blocks[i]] = buf;
            if (i < DIRECT_PTRS) tx.new_inode.direct[i] = data_blocks[i];
        }

        if (indirect_blk >= 0) {
            std::array<char, BLOCK_SIZE> ibuf{};
            for (size_t i = DIRECT_PTRS; i < needed; ++i) {
                int32_t bnum = static_cast<int32_t>(data_blocks[i]);
                std::memcpy(ibuf.data() + (i - DIRECT_PTRS) * sizeof(int32_t), &bnum, sizeof(int32_t));
            }
            tx.block_writes[indirect_blk] = ibuf;
        }

        // Step 1: Write transaction + Commit record to WAL Journal
        tx.committed = true;
        journal_.push_back(tx);

        if (simulate_crash_before_checkpoint) {
            // Simulate power loss after WAL commit but BEFORE main-area checkpoint!
            // Roll back volatile in-memory bitmap reservations as if RAM vanished.
            if (it == dir_.end()) inode_bitmap_[ino] = false;
            for (int b : data_blocks) data_bitmap_[b] = false;
            if (indirect_blk >= 0) data_bitmap_[indirect_blk] = false;
            return true;
        }

        // Step 2: Checkpoint committed tx into main filesystem structures
        apply_tx(journal_.back());
        return true;
    }

    // Write an UNCOMMITTED (torn) journal entry simulating power loss mid-WAL write
    void simulate_uncommitted_torn_write(const std::string& ghost_name) {
        JournalTx torn;
        torn.tx_id = ++next_tx_id_;
        torn.filename = ghost_name;
        torn.inode_id = 15;
        torn.committed = false; // No commit record -> MUST be ignored on recovery!
        journal_.push_back(torn);
    }

    // Replay all committed, uncheckpointed WAL transactions after a crash
    int recover_from_journal() {
        int replayed = 0;
        for (auto& tx : journal_) {
            if (tx.committed && !tx.checkpointed) {
                apply_tx(tx);
                ++replayed;
            }
        }
        // Discard uncommitted torn transactions
        journal_.erase(
            std::remove_if(journal_.begin(), journal_.end(),
                           [](const JournalTx& t) { return !t.committed; }),
            journal_.end());
        return replayed;
    }

    std::optional<std::string> read_file(const std::string& name) const {
        auto it = dir_.find(name);
        if (it == dir_.end()) return std::nullopt;
        const Inode& node = inodes_[it->second];
        if (!node.used) return std::nullopt;

        std::string out;
        out.reserve(node.size);
        std::vector<int> blocks = collect_inode_data_blocks(node);
        for (int b : blocks) {
            size_t rem = node.size - out.size();
            size_t take = std::min(BLOCK_SIZE, rem);
            out.append(disk_[b].data(), take);
        }
        return out;
    }

    bool remove_file(const std::string& name) {
        auto it = dir_.find(name);
        if (it == dir_.end()) return false;
        int ino = it->second;
        free_inode_blocks(ino);
        inodes_[ino] = Inode{};
        inode_bitmap_[ino] = false;
        dir_.erase(it);
        return true;
    }

    // Consistency check (fsck): verify bitmaps match referenced inodes & data blocks with zero leaks
    bool fsck() const {
        std::array<bool, NUM_INODES> seen_ino{};
        std::array<bool, NUM_BLOCKS> seen_blk{};
        for (const auto& kv : dir_) {
            int ino = kv.second;
            if (ino < 0 || ino >= static_cast<int>(NUM_INODES) || !inodes_[ino].used) return false;
            if (seen_ino[ino]) return false;
            seen_ino[ino] = true;
            for (int b : collect_inode_data_blocks(inodes_[ino])) {
                if (b < 0 || b >= static_cast<int>(NUM_BLOCKS) || seen_blk[b]) return false;
                seen_blk[b] = true;
            }
            if (inodes_[ino].indirect >= 0) {
                if (seen_blk[inodes_[ino].indirect]) return false;
                seen_blk[inodes_[ino].indirect] = true;
            }
        }
        return seen_ino == inode_bitmap_ && seen_blk == data_bitmap_;
    }

    size_t used_blocks() const {
        return static_cast<size_t>(std::count(data_bitmap_.begin(), data_bitmap_.end(), true));
    }
    size_t file_count() const { return dir_.size(); }

private:
    int alloc_inode() {
        for (size_t i = 0; i < NUM_INODES; ++i) {
            if (!inode_bitmap_[i]) { inode_bitmap_[i] = true; return static_cast<int>(i); }
        }
        return -1;
    }

    int alloc_block() {
        for (size_t i = 0; i < NUM_BLOCKS; ++i) {
            if (!data_bitmap_[i]) { data_bitmap_[i] = true; return static_cast<int>(i); }
        }
        return -1;
    }

    std::vector<int> collect_inode_data_blocks(const Inode& node) const {
        std::vector<int> blks;
        for (int b : node.direct) if (b >= 0) blks.push_back(b);
        if (node.indirect >= 0) {
            const auto& ibuf = disk_[node.indirect];
            size_t total_needed = (node.size + BLOCK_SIZE - 1) / BLOCK_SIZE;
            for (size_t i = DIRECT_PTRS; i < total_needed; ++i) {
                int32_t bnum = -1;
                std::memcpy(&bnum, ibuf.data() + (i - DIRECT_PTRS) * sizeof(int32_t), sizeof(int32_t));
                if (bnum >= 0) blks.push_back(bnum);
            }
        }
        return blks;
    }

    void free_inode_blocks(int ino) {
        const Inode& node = inodes_[ino];
        for (int b : collect_inode_data_blocks(node)) data_bitmap_[b] = false;
        if (node.indirect >= 0) data_bitmap_[node.indirect] = false;
    }

    void apply_tx(JournalTx& tx) {
        inode_bitmap_[tx.inode_id] = true;
        inodes_[tx.inode_id] = tx.new_inode;
        for (const auto& kv : tx.block_writes) {
            data_bitmap_[kv.first] = true;
            disk_[kv.first] = kv.second;
        }
        dir_[tx.filename] = tx.inode_id;
        tx.checkpointed = true;
    }

    std::array<bool, NUM_INODES> inode_bitmap_{};
    std::array<bool, NUM_BLOCKS> data_bitmap_{};
    std::array<Inode, NUM_INODES> inodes_{};
    std::array<std::array<char, BLOCK_SIZE>, NUM_BLOCKS> disk_{};
    std::map<std::string, int> dir_;
    std::vector<JournalTx> journal_;
    uint64_t next_tx_id_ = 0;
};

static void run_tests() {
    MiniJournalFS fs;
    // 1. Write a large file spanning >4 direct blocks (exercises single-indirect pointer block!)
    std::string payload(420, 'A');
    for (size_t i = 0; i < payload.size(); ++i) payload[i] = static_cast<char>('A' + (i % 26));
    assert(fs.write_file("kernel.log", payload));
    assert(fs.read_file("kernel.log").value() == payload);
    assert(fs.fsck());

    // 2. Simulate crash AFTER WAL commit but BEFORE checkpoint + a torn uncommitted tx
    assert(fs.write_file("wal_crash.txt", "durable-after-power-loss!", /*simulate_crash=*/true));
    fs.simulate_uncommitted_torn_write("torn_ghost.txt");
    // Before recovery, wal_crash.txt is not yet visible in main dir
    assert(!fs.read_file("wal_crash.txt").has_value());

    // 3. Replay WAL journal -> committed tx becomes durable, torn ghost tx is discarded!
    int replayed = fs.recover_from_journal();
    assert(replayed == 1);
    assert(fs.read_file("wal_crash.txt").value() == "durable-after-power-loss!");
    assert(!fs.read_file("torn_ghost.txt").has_value());
    assert(fs.fsck());

    // 4. Delete and verify zero block leaks
    assert(fs.remove_file("kernel.log"));
    assert(fs.remove_file("wal_crash.txt"));
    assert(fs.used_blocks() == 0);
    assert(fs.fsck());
    std::cout << "[PASS] Lab 04 Unix Inode Filesystem + WAL Journal Crash Recovery & fsck verified.\n";
}

int main(int argc, char** argv) {
    if (argc > 1 && std::string(argv[1]) == "--test") {
        run_tests();
        return 0;
    }
    MiniJournalFS fs;
    fs.write_file("init.conf", "scheduler=cfs\npage_size=4096\n");
    fs.write_file("crash_test.bin", "committed-in-wal-before-power-cut", true);
    fs.simulate_uncommitted_torn_write("uncommitted_corrupt.bin");
    std::cout << "Before WAL replay -> files=" << fs.file_count()
              << " (crash_test visible? " << (fs.read_file("crash_test.bin") ? "YES" : "NO") << ")\n";
    int n = fs.recover_from_journal();
    std::cout << "After WAL replay (" << n << " tx replayed) -> files=" << fs.file_count()
              << ", crash_test='" << fs.read_file("crash_test.bin").value()
              << "', torn_ghost=" << (fs.read_file("uncommitted_corrupt.bin") ? "PRESENT" : "DISCARDED")
              << ", fsck=" << (fs.fsck() ? "CLEAN" : "CORRUPT") << "\n";
    return 0;
}
