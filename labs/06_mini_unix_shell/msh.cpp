// Lab 06: Mini POSIX UNIX Shell (msh) in C++17
// Demonstrates core OS process & IPC syscalls:
//   fork(), execvp(), waitpid(), pipe(), dup2(), open(), chdir(), signal()
// Supports:
//   - Multi-stage pipelines: cmd1 | cmd2 | cmd3
//   - I/O redirection: < infile, > outfile, >> appendfile
//   - Builtins: cd, pwd, exit
//   - Non-interactive script execution: ./msh -c "echo hi | wc -c"

#include <csignal>
#include <cstdlib>
#include <fcntl.h>
#include <iostream>
#include <sstream>
#include <string>
#include <sys/wait.h>
#include <unistd.h>
#include <vector>

struct Command {
    std::vector<std::string> argv;
    std::string in_file;
    std::string out_file;
    bool append_out = false;
};

static std::vector<std::string> tokenize(const std::string& line) {
    std::vector<std::string> tokens;
    std::string cur;
    bool in_single = false, in_double = false;
    for (size_t i = 0; i < line.size(); ++i) {
        char c = line[i];
        if (c == '\'' && !in_double) { in_single = !in_single; continue; }
        if (c == '"' && !in_single) { in_double = !in_double; continue; }
        if (!in_single && !in_double) {
            if (std::isspace(static_cast<unsigned char>(c))) {
                if (!cur.empty()) { tokens.push_back(cur); cur.clear(); }
                continue;
            }
            if (c == '|' || c == '<' || c == '>') {
                if (!cur.empty()) { tokens.push_back(cur); cur.clear(); }
                if (c == '>' && i + 1 < line.size() && line[i + 1] == '>') {
                    tokens.push_back(">>");
                    ++i;
                } else {
                    tokens.push_back(std::string(1, c));
                }
                continue;
            }
        }
        cur.push_back(c);
    }
    if (!cur.empty()) tokens.push_back(cur);
    return tokens;
}

static std::vector<Command> parse_pipeline(const std::vector<std::string>& toks) {
    std::vector<Command> cmds(1);
    for (size_t i = 0; i < toks.size(); ++i) {
        const std::string& t = toks[i];
        if (t == "|") {
            cmds.emplace_back();
        } else if (t == "<" && i + 1 < toks.size()) {
            cmds.back().in_file = toks[++i];
        } else if ((t == ">" || t == ">>") && i + 1 < toks.size()) {
            cmds.back().append_out = (t == ">>");
            cmds.back().out_file = toks[++i];
        } else {
            cmds.back().argv.push_back(t);
        }
    }
    return cmds;
}

static int execute_line(const std::string& line) {
    auto toks = tokenize(line);
    if (toks.empty()) return 0;
    auto cmds = parse_pipeline(toks);
    if (cmds.size() == 1 && !cmds[0].argv.empty()) {
        const std::string& bin = cmds[0].argv[0];
        if (bin == "exit") std::exit(0);
        if (bin == "cd") {
            const char* target = cmds[0].argv.size() > 1 ? cmds[0].argv[1].c_str() : std::getenv("HOME");
            if (!target || chdir(target) != 0) {
                std::perror("msh: cd");
                return 1;
            }
            return 0;
        }
        if (bin == "pwd") {
            char buf[4096];
            if (getcwd(buf, sizeof(buf))) std::cout << buf << "\n";
            return 0;
        }
    }

    const size_t n = cmds.size();
    std::vector<std::pair<int, int>> pipes(n > 1 ? n - 1 : 0);
    for (auto& p : pipes) {
        int fds[2];
        if (pipe(fds) != 0) { std::perror("msh: pipe"); return 1; }
        p = {fds[0], fds[1]};
    }

    std::vector<pid_t> pids;
    for (size_t i = 0; i < n; ++i) {
        if (cmds[i].argv.empty()) continue;
        pid_t pid = fork();
        if (pid < 0) { std::perror("msh: fork"); return 1; }
        if (pid == 0) {
            std::signal(SIGINT, SIG_DFL);
            if (i > 0) dup2(pipes[i - 1].first, STDIN_FILENO);
            if (i + 1 < n) dup2(pipes[i].second, STDOUT_FILENO);
            for (const auto& p : pipes) { close(p.first); close(p.second); }

            if (!cmds[i].in_file.empty()) {
                int fd = open(cmds[i].in_file.c_str(), O_RDONLY);
                if (fd < 0) { std::perror("msh: open input"); _exit(126); }
                dup2(fd, STDIN_FILENO);
                close(fd);
            }
            if (!cmds[i].out_file.empty()) {
                int flags = O_WRONLY | O_CREAT | (cmds[i].append_out ? O_APPEND : O_TRUNC);
                int fd = open(cmds[i].out_file.c_str(), flags, 0644);
                if (fd < 0) { std::perror("msh: open output"); _exit(126); }
                dup2(fd, STDOUT_FILENO);
                close(fd);
            }

            std::vector<char*> c_argv;
            for (auto& s : cmds[i].argv) c_argv.push_back(const_cast<char*>(s.c_str()));
            c_argv.push_back(nullptr);
            execvp(c_argv[0], c_argv.data());
            std::perror("msh: execvp");
            _exit(127);
        }
        pids.push_back(pid);
    }

    for (const auto& p : pipes) { close(p.first); close(p.second); }
    int last_status = 0;
    for (pid_t pid : pids) {
        int status = 0;
        waitpid(pid, &status, 0);
        if (WIFEXITED(status)) last_status = WEXITSTATUS(status);
    }
    return last_status;
}

int main(int argc, char** argv) {
    std::signal(SIGINT, SIG_IGN);
    if (argc >= 3 && std::string(argv[1]) == "-c") {
        return execute_line(argv[2]);
    }
    std::string line;
    while (true) {
        std::cout << "msh> " << std::flush;
        if (!std::getline(std::cin, line)) break;
        execute_line(line);
    }
    return 0;
}
