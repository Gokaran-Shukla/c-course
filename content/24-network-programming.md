---
title: Network Programming with Sockets
part: Part V · Professional C
focus: ★★☆ Advanced
time: 10 h
summary: How programs talk over networks — the TCP/IP layers, addresses, ports and network byte order; the socket API and the lifecycle of TCP clients and servers; streams versus messages, partial reads and writes, and length-prefixed framing; parsing a text protocol (HTTP) safely; serving many clients from one thread with non-blocking sockets and poll. Project: tiny-httpd, a poll-based HTTP/1.0 server with a built-in test client that exercises concurrent and fragmented requests.
---

Almost every server you use — web servers like nginx, databases like PostgreSQL and Redis, the SSH daemon — is a C program built on the **socket API**, which has barely changed since 1983. This module teaches that API and, more importantly, the habits that make network code correct: **never assume a read returns a whole message**, **validate everything the network sends you**, and **never block on one client while others wait**.

:::note About running these examples
The examples connect to themselves over the loopback interface (127.0.0.1) or use `socketpair`, so they need no internet access. They run on any Linux or macOS machine. The in-browser runner's sandbox may refuse to create network sockets; if a run fails with "Operation not permitted", compile it locally. The exercises use `socketpair`, which works everywhere.
:::

## 24.1 Addresses, ports and byte order

Data crosses a network through a stack of protocol **layers**, each wrapping the one above:

:::figure The TCP/IP stack. Your program writes bytes to a socket; the kernel adds TCP, IP and link-layer headers on the way out and strips them on the way in
<svg class="dg" viewBox="0 0 680 210" width="680" role="img">
<g class="sm">
<rect class="boxa" x="20" y="20" width="240" height="34" rx="5"/><text x="140" y="42" text-anchor="middle" class="b">application: HTTP, SSH, DNS…</text>
<rect class="boxg" x="20" y="62" width="240" height="34" rx="5"/><text x="140" y="84" text-anchor="middle" class="b">transport: TCP (stream) / UDP</text>
<rect class="box" x="20" y="104" width="240" height="34" rx="5"/><text x="140" y="126" text-anchor="middle" class="b">network: IPv4 / IPv6 addresses</text>
<rect class="boxw" x="20" y="146" width="240" height="34" rx="5"/><text x="140" y="168" text-anchor="middle" class="b">link: Ethernet, Wi-Fi</text>
</g>
<g class="mono sm">
<rect class="boxw" x="300" y="146" width="60" height="34"/><text x="330" y="168" text-anchor="middle">eth</text>
<rect class="box" x="360" y="146" width="70" height="34"/><text x="395" y="168" text-anchor="middle">IP hdr</text>
<rect class="boxg" x="430" y="146" width="80" height="34"/><text x="470" y="168" text-anchor="middle">TCP hdr</text>
<rect class="boxa" x="510" y="146" width="150" height="34"/><text x="585" y="168" text-anchor="middle">"GET / HTTP/1.0…"</text>
</g>
<text x="300" y="130" class="sm t-mut">one packet on the wire:</text>
<text x="300" y="40" class="sm">TCP adds: ports (which program), sequence numbers,</text>
<text x="300" y="58" class="sm">retransmission and ordering → a reliable byte stream</text>
<text x="300" y="84" class="sm">IP adds: source and destination addresses, routing</text>
<text x="20" y="202" class="sm t-mut">a socket is identified by (protocol, local address:port, remote address:port)</text>
</svg>
:::

An IPv4 address is a 32-bit number, usually written as four decimal bytes (`192.168.1.20`); a **port** (16 bits) selects the program on that host (HTTP uses 80, HTTPS 443, SSH 22). On the wire, every multi-byte number is in **network byte order** — big-endian — so C provides conversions: `htons`/`htonl` (host to network, short/long) and `ntohs`/`ntohl`. Forgetting them is the classic bug that makes a server listen on port 36895 instead of 8080 (0x1F90 byte-swapped is 0x901F).

```c
#include <arpa/inet.h>
#include <stdio.h>

int main(void) {
    struct in_addr a;
    if (inet_pton(AF_INET, "192.168.1.20", &a) != 1) return 1;     /* text -> binary (network order) */
    unsigned char *b = (unsigned char *)&a.s_addr;
    printf("bytes in memory: %u %u %u %u\n", b[0], b[1], b[2], b[3]);
    printf("as a host-order number: 0x%08X\n", ntohl(a.s_addr));
    printf("port 8080 in network order: 0x%04X\n", htons(8080));
    char text[INET_ADDRSTRLEN];
    inet_ntop(AF_INET, &a, text, sizeof text);                     /* binary -> text */
    printf("back to text: %s\n", text);
    return 0;
}
```

:::quiz single
A server calls `addr.sin_port = 8080;` without `htons`. On a little-endian machine, which port does it actually listen on?
- [ ] 8080
- [x] 36895 (0x901F), because the bytes 0x1F 0x90 are read in network order as 0x901F
- [ ] 80
- [ ] A random free port
> Always `htons(port)`. Compilers can't warn: both are just integers.
:::

:::quiz multi
Which statements are true?
- [x] TCP provides a reliable, ordered byte stream, but no message boundaries
- [x] UDP preserves message (datagram) boundaries but may lose, duplicate or reorder them
- [x] Network byte order is big-endian
- [ ] A port number identifies a computer on the network
> Ports identify programs (sockets) on a host; addresses identify hosts.
:::

:::exercise Parse an IPv4 address
Write `int parse_ipv4(const char *s, uint32_t *out)` that parses dotted-decimal text into a host-order 32-bit value (`"192.168.1.20"` → `0xC0A80114`). Require exactly four parts separated by single dots, each 1–3 digits with no leading zeros (except `"0"` itself), each ≤ 255, and nothing else in the string. Return 1 on success, 0 otherwise (leaving `*out` unchanged).
```c starter
#include <stdint.h>
#include <stdio.h>

int parse_ipv4(const char *s, uint32_t *out) {
    unsigned a, b, c, d;
    if (sscanf(s, "%u.%u.%u.%u", &a, &b, &c, &d) != 4) return 0;
    *out = a << 24 | b << 16 | c << 8 | d;
    return 1;
}
```
```c solution
#include <ctype.h>
#include <stdint.h>

int parse_ipv4(const char *s, uint32_t *out) {
    uint32_t value = 0;
    for (int part = 0; part < 4; part++) {
        if (part > 0) {
            if (*s != '.')
                return 0;
            s++;
        }
        if (!isdigit((unsigned char)*s))
            return 0;
        if (s[0] == '0' && isdigit((unsigned char)s[1]))
            return 0;
        unsigned v = 0;
        int digits = 0;
        while (isdigit((unsigned char)*s) && digits < 4) {
            v = v * 10 + (unsigned)(*s++ - '0');
            digits++;
        }
        if (digits > 3 || v > 255)
            return 0;
        value = value << 8 | v;
    }
    if (*s != '\0')
        return 0;
    *out = value;
    return 1;
}
```
```c tests
#include <stdint.h>
int main(void) {
    uint32_t ip = 7;
    CHECK_INT(parse_ipv4("192.168.1.20", &ip), 1); CHECK_UINT(ip, 0xC0A80114u);
    CHECK_INT(parse_ipv4("0.0.0.0", &ip), 1); CHECK_UINT(ip, 0);
    CHECK_INT(parse_ipv4("255.255.255.255", &ip), 1); CHECK_UINT(ip, 0xFFFFFFFFu);
    CHECK_INT(parse_ipv4("256.1.1.1", &ip), 0);
    CHECK_INT(parse_ipv4("1.2.3", &ip), 0);
    CHECK_INT(parse_ipv4("1.2.3.4.5", &ip), 0);
    CHECK_INT(parse_ipv4("01.2.3.4", &ip), 0);
    CHECK_INT(parse_ipv4("1..2.3", &ip), 0);
    CHECK_INT(parse_ipv4("1.2.3.4 ", &ip), 0);
    CHECK_INT(parse_ipv4("1.2.3.0004", &ip), 0);
    CHECK_INT(parse_ipv4("", &ip), 0);
    CHECK_UINT(ip, 0xFFFFFFFFu);
    return CM_DONE();
}
```
- **L6–L11** Four parts; every part after the first must be preceded by exactly one dot.
- **L12–L13** Each part must start with a digit — this rejects empty parts (`1..2`), signs and spaces, all of which `%u` would happily skip or accept.
- **L14–L15** No leading zeros: `01` is ambiguous (some old parsers read it as octal), so modern parsers reject it.
- **L16–L21** Read up to four digits (a fourth means the part is too long). The value can't overflow `unsigned` with at most 4 digits.
- **L22–L24** Range check, then shift the byte into place: the first part ends up in the top byte.
- **L26–L29** Nothing may follow the fourth part. The starter's `sscanf` accepted `256.1.1.1` (values aren't range-checked), `1.2.3.4.5` and trailing junk (it stops after four numbers), and `"%u"` even accepts `-1`.
:::

## 24.2 The socket lifecycle

A **socket** is a file descriptor for a network endpoint: once connected, you `send` and `recv` on it (or plain `write` and `read`). Servers and clients use a fixed sequence of calls:

:::figure The TCP client/server lifecycle. connect and accept complete the three-way handshake; afterwards both sides are symmetric byte streams until one closes
<svg class="dg" viewBox="0 0 680 290" width="680" role="img">
<defs><marker id="ah241" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<text x="130" y="20" text-anchor="middle" class="b">server</text><text x="550" y="20" text-anchor="middle" class="b">client</text>
<g class="mono sm">
<rect class="boxg" x="40" y="32" width="180" height="26" rx="4"/><text x="130" y="50" text-anchor="middle">socket()</text>
<rect class="boxg" x="40" y="64" width="180" height="26" rx="4"/><text x="130" y="82" text-anchor="middle">bind(addr:port)</text>
<rect class="boxg" x="40" y="96" width="180" height="26" rx="4"/><text x="130" y="114" text-anchor="middle">listen(backlog)</text>
<rect class="boxa" x="40" y="128" width="180" height="26" rx="4"/><text x="130" y="146" text-anchor="middle">accept() → new fd</text>
<rect class="box" x="40" y="178" width="180" height="26" rx="4"/><text x="130" y="196" text-anchor="middle">recv() / send()</text>
<rect class="boxw" x="40" y="240" width="180" height="26" rx="4"/><text x="130" y="258" text-anchor="middle">close()</text>
<rect class="boxg" x="460" y="32" width="180" height="26" rx="4"/><text x="550" y="50" text-anchor="middle">socket()</text>
<rect class="boxa" x="460" y="128" width="180" height="26" rx="4"/><text x="550" y="146" text-anchor="middle">connect(addr:port)</text>
<rect class="box" x="460" y="178" width="180" height="26" rx="4"/><text x="550" y="196" text-anchor="middle">send() / recv()</text>
<rect class="boxw" x="460" y="240" width="180" height="26" rx="4"/><text x="550" y="258" text-anchor="middle">close()</text>
</g>
<line class="lnA" x1="460" y1="136" x2="224" y2="136" marker-end="url(#ah241)"/><text x="340" y="128" text-anchor="middle" class="sm t-acc">SYN</text>
<line class="lnA" x1="220" y1="146" x2="456" y2="146" marker-end="url(#ah241)"/><text x="340" y="160" text-anchor="middle" class="sm t-acc">SYN-ACK, then ACK</text>
<line class="lnA" x1="460" y1="188" x2="224" y2="188" marker-end="url(#ah241)"/><text x="340" y="182" text-anchor="middle" class="sm">request bytes</text>
<line class="lnA" x1="220" y1="198" x2="456" y2="198" marker-end="url(#ah241)"/><text x="340" y="214" text-anchor="middle" class="sm">response bytes</text>
<text x="340" y="252" text-anchor="middle" class="sm t-mut">FIN: recv() returns 0 = end of stream</text>
</svg>
:::

The two most important rules of socket I/O:

1. `send` may accept **fewer** bytes than you passed, and `recv` may return **any** number of bytes from 1 up to the buffer size — a 1000-byte message may arrive as 1000, or as 300 + 700, or as 1 + 999. Loop until done.
2. `recv` returning **0** means the peer closed its side: no more data will come. −1 is an error (retry on `EINTR`).

Also: writing to a socket whose peer has closed raises `SIGPIPE`, which kills the process by default. Servers pass `MSG_NOSIGNAL` to `send` (Linux) or ignore the signal.

:::quiz single
A client sends a 4-byte length followed by a 2000-byte payload. The server calls `recv(fd, buf, 4096, 0)` once and gets 1460 bytes. What should it do?
- [ ] Treat it as an error
- [ ] Use the 1460 bytes as the whole message
- [x] Keep calling recv until it has the 4-byte header and then all 2000 payload bytes
- [ ] Call `connect` again
> TCP delivers bytes in order but in arbitrary chunks — often one network packet (~1460 bytes) at a time.
:::

:::quiz multi
Which statements about the socket API are true?
- [x] `accept` returns a new descriptor for each client, while the listening socket keeps accepting others
- [x] Binding to port 0 makes the kernel choose a free port, which `getsockname` reveals
- [x] `SO_REUSEADDR` lets a restarted server bind its port while old connections are in TIME_WAIT
- [ ] `listen` blocks until a client connects
> `listen` just marks the socket as passive; `accept` is what waits.
:::

:::exercise send_all and recv_exact
Write `ssize_t send_all(int fd, const void *buf, size_t n)` (send everything, retrying after short sends and `EINTR`; return n or −1) and `ssize_t recv_exact(int fd, void *buf, size_t n)` (receive exactly n bytes unless the peer closes first; return the number received, or −1 on error). The test sends 300 000 bytes through a `socketpair` from a child process — far more than the socket buffer, so it arrives in many pieces.
```c starter
#define _POSIX_C_SOURCE 200809L
#include <sys/socket.h>
#include <sys/types.h>

ssize_t send_all(int fd, const void *buf, size_t n) {
    return send(fd, buf, n, 0);
}

ssize_t recv_exact(int fd, void *buf, size_t n) {
    return recv(fd, buf, n, 0);
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <sys/socket.h>
#include <sys/types.h>

ssize_t send_all(int fd, const void *buf, size_t n) {
    const char *p = buf;
    size_t off = 0;
    while (off < n) {
        ssize_t w = send(fd, p + off, n - off, MSG_NOSIGNAL);
        if (w < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        off += (size_t)w;
    }
    return (ssize_t)n;
}

ssize_t recv_exact(int fd, void *buf, size_t n) {
    char *p = buf;
    size_t off = 0;
    while (off < n) {
        ssize_t r = recv(fd, p + off, n - off, 0);
        if (r < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        if (r == 0)
            break;
        off += (size_t)r;
    }
    return (ssize_t)off;
}
```
```c tests
#include <stdlib.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>
int main(void) {
    enum { N = 300000 };
    int sv[2];
    CHECK_INT(socketpair(AF_UNIX, SOCK_STREAM, 0, sv), 0);
    unsigned char *data = malloc(N), *got = malloc(N + 10);
    for (int i = 0; i < N; i++) data[i] = (unsigned char)(i * 7 + 3);
    fflush(stdout);
    pid_t pid = fork();
    if (pid == 0) { close(sv[0]); _exit(send_all(sv[1], data, N) == N ? 0 : 1); }
    close(sv[1]);
    CHECK(recv_exact(sv[0], got, N) == N);
    int same = 1;
    for (int i = 0; i < N; i++) if (got[i] != data[i]) { same = 0; break; }
    CHECK(same);
    CHECK(recv_exact(sv[0], got, 10) == 0);
    int st; waitpid(pid, &st, 0);
    CHECK(WIFEXITED(st) && WEXITSTATUS(st) == 0);
    close(sv[0]); free(data); free(got);
    return CM_DONE();
}
```
- **L6–L18** `send_all` keeps an offset into the buffer and sends the rest until everything is out. `MSG_NOSIGNAL` turns "peer has closed" into an `EPIPE` error instead of a process-killing `SIGPIPE`. On a blocking socket, `send` waits when the socket buffer is full — here, until the parent has read enough.
- **L20–L34** `recv_exact` mirrors it: accumulate until n bytes have arrived. A return of 0 means the peer closed, so report how many bytes did arrive — the caller can tell "complete" (n) from "truncated" (less). The test's final call returns 0 because the child closed its end. The starter made a single call each way, so the receiver got only the first chunk (typically a few kilobytes) of the 300 000 bytes.
:::

## 24.3 Streams versus messages: framing

TCP gives you a **byte stream** with no boundaries. If a client sends two messages back to back, the server may receive them glued together, or split in the middle. An application protocol must therefore define **framing** — how to find where each message ends:

:::figure The same two messages ("hi", "hello") as sent, and as they might be received in chunks. A length prefix lets the receiver reassemble them whatever the chunking
<svg class="dg" viewBox="0 0 680 180" width="680" role="img">
<text x="20" y="22" class="sm b">sent (2-byte big-endian length + payload):</text>
<g class="mono sm">
<rect class="boxr" x="20" y="32" width="70" height="30"/><text x="55" y="52" text-anchor="middle">00 02</text>
<rect class="boxg" x="90" y="32" width="60" height="30"/><text x="120" y="52" text-anchor="middle">h i</text>
<rect class="boxr" x="150" y="32" width="70" height="30"/><text x="185" y="52" text-anchor="middle">00 05</text>
<rect class="boxg" x="220" y="32" width="150" height="30"/><text x="295" y="52" text-anchor="middle">h e l l o</text>
</g>
<text x="20" y="92" class="sm b">received by three recv() calls:</text>
<g class="mono sm">
<rect class="boxa" x="20" y="102" width="105" height="30"/><text x="72" y="122" text-anchor="middle">00 02 h</text>
<rect class="boxw" x="135" y="102" width="105" height="30"/><text x="187" y="122" text-anchor="middle">i 00</text>
<rect class="box" x="250" y="102" width="150" height="30"/><text x="325" y="122" text-anchor="middle">05 h e l l o</text>
</g>
<text x="420" y="122" class="sm t-mut">← boundaries fall anywhere</text>
<text x="20" y="160" class="sm t-good">decoder: buffer bytes; while (have ≥ 2 and have ≥ 2 + length) → emit one frame and remove it</text>
</svg>
:::

Common framing schemes are a **length prefix** (binary protocols such as PostgreSQL's, or gRPC), a **delimiter** (a newline in Redis's protocol and in SMTP; `\r\n\r\n` at the end of HTTP headers), and fixed-size records.

:::quiz single
A protocol separates messages with newlines. What must the receiver do with the bytes after the last newline in a chunk?
- [ ] Discard them
- [ ] Treat them as a complete message
- [x] Keep them in a buffer and prepend them to the next chunk
- [ ] Close the connection
> They are the start of the next message.
:::

:::quiz multi
Why must a decoder enforce a maximum frame length?
- [x] A malicious or buggy peer could announce a 4 GB frame and make the server allocate huge buffers
- [x] It bounds the memory used per connection
- [ ] TCP can't carry large messages
- [ ] Length prefixes are always one byte
> Validate every length before trusting it — the same rule as for file formats.
:::

:::exercise A length-prefixed frame decoder
Each frame is a 2-byte **big-endian** payload length followed by that many payload bytes (at most 1000). Implement `int dec_feed(Decoder *d, const unsigned char *data, size_t n, FrameFn fn, void *ctx)`: append the new bytes to the decoder's buffer, call `fn(payload, len, ctx)` for **every** complete frame now available, in order, remove them, and keep any incomplete remainder for the next call. Return the number of frames delivered, or −1 if a frame announces more than 1000 bytes. A zero-initialised `Decoder` is empty.
```c starter
#include <stddef.h>
#include <string.h>

typedef struct { unsigned char buf[1100]; size_t len; } Decoder;
typedef void (*FrameFn)(const unsigned char *payload, size_t n, void *ctx);

int dec_feed(Decoder *d, const unsigned char *data, size_t n, FrameFn fn, void *ctx) {
    (void)d;
    size_t len = (size_t)data[0] << 8 | data[1];
    fn(data + 2, len, ctx);
    (void)n;
    return 1;
}
```
```c solution
#include <stddef.h>
#include <string.h>

typedef struct { unsigned char buf[1100]; size_t len; } Decoder;
typedef void (*FrameFn)(const unsigned char *payload, size_t n, void *ctx);

int dec_feed(Decoder *d, const unsigned char *data, size_t n, FrameFn fn, void *ctx) {
    int frames = 0;
    while (n > 0) {
        size_t room = sizeof d->buf - d->len;
        size_t take = n < room ? n : room;
        memcpy(d->buf + d->len, data, take);
        d->len += take;
        data += take;
        n -= take;
        for (;;) {
            if (d->len < 2)
                break;
            size_t plen = (size_t)d->buf[0] << 8 | d->buf[1];
            if (plen > 1000)
                return -1;
            if (d->len < 2 + plen)
                break;
            fn(d->buf + 2, plen, ctx);
            frames++;
            memmove(d->buf, d->buf + 2 + plen, d->len - 2 - plen);
            d->len -= 2 + plen;
        }
    }
    return frames;
}
```
```c tests
#include <string.h>
typedef struct { char text[256]; int count; } Log;
static void collect(const unsigned char *p, size_t n, void *ctx) {
    Log *lg = ctx;
    size_t used = strlen(lg->text);
    memcpy(lg->text + used, p, n);
    lg->text[used + n] = '|';
    lg->text[used + n + 1] = '\0';
    lg->count++;
}
static void count_only(const unsigned char *p, size_t n, void *ctx) {
    (void)p;
    if (n == 998) ((Log *)ctx)->count++;
}
int main(void) {
    const unsigned char stream[] = {0, 2, 'h', 'i', 0, 5, 'h', 'e', 'l', 'l', 'o', 0, 0, 0, 3, 'e', 'n', 'd'};
    Decoder d = {{0}, 0};
    Log lg = {"", 0};
    CHECK_INT(dec_feed(&d, stream, 3, collect, &lg), 0);
    CHECK_INT(dec_feed(&d, stream + 3, 2, collect, &lg), 1);
    CHECK_INT(dec_feed(&d, stream + 5, 8, collect, &lg), 2);
    CHECK_INT(dec_feed(&d, stream + 13, 5, collect, &lg), 1);
    CHECK_STR(lg.text, "hi|hello||end|");
    CHECK_UINT(d.len, 0);
    Decoder d2 = {{0}, 0};
    Log lg2 = {"", 0};
    CHECK_INT(dec_feed(&d2, stream, sizeof stream, collect, &lg2), 4);
    CHECK_STR(lg2.text, "hi|hello||end|");
    const unsigned char evil[] = {0xFF, 0xFF, 'x'};
    Decoder d3 = {{0}, 0};
    CHECK_INT(dec_feed(&d3, evil, 3, collect, &lg2), -1);
    unsigned char big[2000];
    for (int i = 0; i < 2000; i += 1000) { big[i] = 0x03; big[i + 1] = 0xE6; memset(big + i + 2, 'z', 998); }
    Decoder d4 = {{0}, 0};
    static Log lg4;
    CHECK_INT(dec_feed(&d4, big, 2000, count_only, &lg4), 2);
    CHECK_INT(lg4.count, 2);
    return CM_DONE();
}
```
- **L8–L15** The input may be larger than the buffer's free space (the decoder's buffer is 1100 bytes, but one call might deliver many frames), so copy in as much as fits, process, and repeat until all input is consumed.
- **L17–L18** A frame needs at least its 2-byte header.
- **L19–L21** Decode the big-endian length and **validate it before waiting for the payload** — otherwise an attacker could make the decoder wait forever for a frame that can never fit.
- **L22–L23** Not all payload bytes are here yet: keep them for the next call.
- **L24–L27** Deliver the frame, then shift the remaining bytes to the front with `memmove` (the ranges overlap). A zero-length frame (the `0 0` in the test) is legal and delivered as an empty payload.
- The starter assumed each call delivered exactly one whole frame, which TCP never promises.
:::

## 24.4 Text protocols: parsing HTTP safely

HTTP/1.x is a text protocol. A request is a **request line**, header lines, and an empty line, each ending in `\r\n`:

```text
GET /hello?name=Ada HTTP/1.1\r\n
Host: localhost:8080\r\n
User-Agent: curl/8.5.0\r\n
\r\n
```

The response mirrors it: a status line (`HTTP/1.0 200 OK`), headers (`Content-Length: 12`), an empty line, and the body. Every byte comes from an untrusted peer, so a parser must bound every length, reject anything malformed, and never assume a terminator is present. Many famous server vulnerabilities were bugs in exactly this code.

:::quiz single
How does an HTTP/1.x server know it has received all of a request's headers?
- [ ] When recv returns 0
- [x] When it has seen the empty line, `\r\n\r\n`
- [ ] After exactly one recv call
- [ ] When the Host header arrives
> For a body, the Content-Length header says how many more bytes to read.
:::

:::quiz multi
Which checks belong in a robust HTTP request-line parser?
- [x] A maximum length for the method, target and the whole header block
- [x] The target must start with `/`
- [x] The version must be one the server supports
- [ ] Trust the client's Content-Length without limits
> Cap it, or a client can make the server allocate gigabytes.
:::

:::exercise Parse an HTTP request line
Write `int parse_request_line(const char *line, Req *out)` for a line **without** its `\r\n`. The format is `METHOD SP TARGET SP VERSION`, with exactly one space between the parts. The method is 1–7 uppercase letters; the target starts with `/`, has no spaces, and is at most 255 characters; the version is exactly `HTTP/1.0` or `HTTP/1.1`. Fill `out` (method, target and `minor` = 0 or 1) and return 0, or return −1 for anything invalid.
```c starter
#include <stdio.h>

typedef struct { char method[8]; char target[256]; int minor; } Req;

int parse_request_line(const char *line, Req *out) {
    char version[16];
    if (sscanf(line, "%s %s %s", out->method, out->target, version) != 3) return -1;
    out->minor = version[7] - '0';
    return 0;
}
```
```c solution
#include <string.h>

typedef struct { char method[8]; char target[256]; int minor; } Req;

int parse_request_line(const char *line, Req *out) {
    const char *sp1 = strchr(line, ' ');
    if (sp1 == NULL)
        return -1;
    const char *sp2 = strchr(sp1 + 1, ' ');
    if (sp2 == NULL || strchr(sp2 + 1, ' ') != NULL)
        return -1;
    size_t mlen = (size_t)(sp1 - line), tlen = (size_t)(sp2 - sp1 - 1);
    if (mlen == 0 || mlen >= sizeof out->method || tlen == 0 || tlen >= sizeof out->target)
        return -1;
    for (size_t i = 0; i < mlen; i++)
        if (line[i] < 'A' || line[i] > 'Z')
            return -1;
    if (sp1[1] != '/')
        return -1;
    const char *ver = sp2 + 1;
    if (strcmp(ver, "HTTP/1.0") != 0 && strcmp(ver, "HTTP/1.1") != 0)
        return -1;
    memcpy(out->method, line, mlen);
    out->method[mlen] = '\0';
    memcpy(out->target, sp1 + 1, tlen);
    out->target[tlen] = '\0';
    out->minor = ver[7] - '0';
    return 0;
}
```
```c tests
#include <string.h>
int main(void) {
    Req r;
    CHECK_INT(parse_request_line("GET /index.html HTTP/1.1", &r), 0);
    CHECK_STR(r.method, "GET"); CHECK_STR(r.target, "/index.html"); CHECK_INT(r.minor, 1);
    CHECK_INT(parse_request_line("POST /api?x=1 HTTP/1.0", &r), 0);
    CHECK_INT(r.minor, 0);
    CHECK_INT(parse_request_line("GET  /double-space HTTP/1.1", &r), -1);
    CHECK_INT(parse_request_line("get / HTTP/1.1", &r), -1);
    CHECK_INT(parse_request_line("GET index.html HTTP/1.1", &r), -1);
    CHECK_INT(parse_request_line("GET / HTTP/2.0", &r), -1);
    CHECK_INT(parse_request_line("GET / HTTP/1.1 extra", &r), -1);
    CHECK_INT(parse_request_line("VERYLONGMETHOD / HTTP/1.1", &r), -1);
    char longline[400] = "GET /";
    memset(longline + 5, 'a', 300);
    strcpy(longline + 305, " HTTP/1.1");
    CHECK_INT(parse_request_line(longline, &r), -1);
    CHECK_INT(parse_request_line("GET /", &r), -1);
    return CM_DONE();
}
```
- **L6–L11** Locate exactly two spaces: a third space means extra fields, and a doubled space makes the target empty (caught next). Splitting by position, instead of `%s`, keeps full control over what's accepted.
- **L12–L14** Lengths are computed from pointers and checked against the destination buffers **before** copying. The starter's unbounded `%s` let a long method or target overflow `out->method` and `out->target` — a textbook remote buffer overflow.
- **L15–L17** The method must be uppercase letters only (methods are case-sensitive).
- **L18–L19** The target must be an absolute path.
- **L20–L22** Only versions we actually speak. The starter read `version[7]` without checking the version at all — for a short version string that's an uninitialised read.
- **L23–L28** Commit the results only after full validation.
:::

## 24.5 Serving many clients: non-blocking I/O and poll

A server that calls blocking `recv` on one client can't serve anyone else while it waits. The three standard designs:

| Design | How | Trade-offs |
|---|---|---|
| process per client | `fork` after `accept` | simple, isolated; heavy, slow to start |
| thread per client | `pthread_create` after `accept` | simpler shared state; thousands of threads cost memory and scheduling |
| **event loop** | one thread, non-blocking sockets, `poll`/`epoll`/`kqueue` | scales to tens of thousands of connections (nginx, Redis, Node.js); code is a state machine |

`poll(fds, n, timeout)` waits until **any** of the descriptors is ready — readable (`POLLIN`), writable (`POLLOUT`), or closed or in error (`POLLHUP`, `POLLERR`) — and reports which in each `revents`. The loop then does whatever work is possible **without blocking** on each ready descriptor, and goes back to `poll`:

:::figure An event loop. Each connection is a small state machine (reading the request → writing the response → closed). Nothing ever blocks except poll itself
<svg class="dg" viewBox="0 0 680 200" width="680" role="img">
<defs><marker id="ah242" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<rect class="boxa" x="260" y="20" width="160" height="40" rx="20"/><text x="340" y="45" text-anchor="middle" class="b">poll(all fds)</text>
<rect class="boxg" x="20" y="110" width="170" height="44" rx="6"/><text x="105" y="130" text-anchor="middle" class="sm b">listen fd readable</text><text x="105" y="146" text-anchor="middle" class="sm">accept → add conn</text>
<rect class="box" x="255" y="110" width="170" height="44" rx="6"/><text x="340" y="130" text-anchor="middle" class="sm b">conn readable</text><text x="340" y="146" text-anchor="middle" class="sm">recv → parse → respond</text>
<rect class="boxw" x="490" y="110" width="170" height="44" rx="6"/><text x="575" y="130" text-anchor="middle" class="sm b">conn writable</text><text x="575" y="146" text-anchor="middle" class="sm">send rest → close</text>
<line class="lnA" x1="300" y1="60" x2="120" y2="106" marker-end="url(#ah242)"/>
<line class="lnA" x1="340" y1="60" x2="340" y2="106" marker-end="url(#ah242)"/>
<line class="lnA" x1="380" y1="60" x2="560" y2="106" marker-end="url(#ah242)"/>
<path class="lnA" d="M105,154 C105,190 340,195 340,160" fill="none" opacity="0.4"/>
<text x="340" y="190" text-anchor="middle" class="sm t-mut">handle every ready fd, then loop back to poll</text>
</svg>
:::

:::quiz single
Why are sockets made non-blocking (`O_NONBLOCK`) in an event loop, even though poll said they were ready?
- [ ] poll doesn't work with blocking sockets
- [x] Readiness can be spurious or change before the call, and a single blocking call would freeze every other client
- [ ] Non-blocking sockets are faster
- [ ] To avoid SIGPIPE
> A non-blocking call returns −1 with `EAGAIN` instead of waiting.
:::

:::quiz multi
Which statements about poll-based servers are true?
- [x] Each connection needs its own buffers and state, since its request may arrive across many loop iterations
- [x] A long computation inside the loop delays every client
- [x] Linux's `epoll` avoids passing the whole descriptor list on every call, so it scales better than poll for thousands of connections
- [ ] The listening socket can't be polled
> A readable listening socket means a connection is waiting to be accepted.
:::

:::exercise Drain the ready descriptors
Write `int drain_ready(const int *fds, int n, char *out, size_t size)` (n ≤ 16): call `poll` once with a timeout of 0 on all `fds` for `POLLIN`; for each descriptor that is readable, `read` up to 63 bytes and append `"<index>:<data>;"` to `out` (in index order, NUL-terminated, never overflowing `size`). Return the number of readable descriptors, or −1 if `poll` fails.
```c starter
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <string.h>
#include <unistd.h>

int drain_ready(const int *fds, int n, char *out, size_t size) {
    int ready = 0;
    out[0] = '\0';
    for (int i = 0; i < n; i++) {
        char buf[64];
        ssize_t r = read(fds[i], buf, 63);
        if (r > 0) {
            buf[r] = '\0';
            size_t used = strlen(out);
            snprintf(out + used, size - used, "%d:%s;", i, buf);
            ready++;
        }
    }
    return ready;
}
```
```c solution
#define _POSIX_C_SOURCE 200809L
#include <poll.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

int drain_ready(const int *fds, int n, char *out, size_t size) {
    struct pollfd p[16];
    if (n < 0 || n > 16 || size == 0)
        return -1;
    for (int i = 0; i < n; i++)
        p[i] = (struct pollfd){fds[i], POLLIN, 0};
    if (poll(p, (nfds_t)n, 0) < 0)
        return -1;
    int ready = 0;
    size_t used = 0;
    out[0] = '\0';
    for (int i = 0; i < n; i++) {
        if (!(p[i].revents & POLLIN))
            continue;
        ready++;
        char buf[64];
        ssize_t r = read(fds[i], buf, 63);
        if (r < 0)
            r = 0;
        buf[r] = '\0';
        int w = snprintf(out + used, size - used, "%d:%s;", i, buf);
        if (w > 0 && (size_t)w < size - used)
            used += (size_t)w;
    }
    return ready;
}
```
```c tests
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>
int main(void) {
    int a[2], b[2], c[2];
    socketpair(AF_UNIX, SOCK_STREAM, 0, a);
    socketpair(AF_UNIX, SOCK_STREAM, 0, b);
    socketpair(AF_UNIX, SOCK_STREAM, 0, c);
    write(a[1], "alpha", 5);
    write(c[1], "gamma", 5);
    int fds[3] = {a[0], b[0], c[0]};
    char out[64];
    CHECK_INT(drain_ready(fds, 3, out, sizeof out), 2);
    CHECK_STR(out, "0:alpha;2:gamma;");
    CHECK_INT(drain_ready(fds, 3, out, sizeof out), 0);
    CHECK_STR(out, "");
    close(b[1]);
    CHECK_INT(drain_ready(fds, 3, out, sizeof out), 1);
    CHECK_STR(out, "1:;");
    for (int i = 0; i < 2; i++) { close(a[i]); close(c[i]); }
    close(b[0]);
    return CM_DONE();
}
```
- **L8–L12** Validate the arguments, then build the `pollfd` array asking for readability on every descriptor.
- **L13–L14** A timeout of 0 makes `poll` return immediately: a non-blocking check of which descriptors have data. (In a server loop the timeout would be −1, wait forever, or the time until the next timer fires.)
- **L18–L21** Only touch descriptors that `poll` marked readable. The starter called `read` on every descriptor, so it **blocked forever** on the empty `b` — exactly the bug that freezes a naive server. (Here, the test would hang until the runner's time limit.)
- **L22–L26** Read what's available. A descriptor whose peer has closed is "readable" too: `read` returns 0 (end of stream), which the test sees as `1:;` after closing `b[1]`. A real server would close such a connection.
- **L27–L29** Append to the output with a bounded `snprintf`.
:::

## Module project: tiny-httpd

**Goal.** Build an HTTP/1.0 server with a **single-threaded poll event loop**, and a test client that exercises it, in one program:

- Routes: `/` (a welcome text), `/hello?name=…` (with URL decoding of `+` and `%XX`), `/stats` (the number of GET requests served) and 404 for anything else; 405 for methods other than GET; 400 for malformed request lines.
- Each connection is a state machine with its own input and output buffers, so requests can arrive in pieces and several clients can be served at once.
- The program binds to an ephemeral port on 127.0.0.1, forks a client process that sends normal, invalid and **fragmented** requests — including one connection that sends half a request and waits while another connection is served — and prints the responses.

:::answer Full solution with line-by-line explanation
```c
#define _POSIX_C_SOURCE 200809L
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

#define MAX_CONNS 16
#define BUF 2048

typedef struct {
    int fd;
    char in[BUF];
    size_t inlen;
    char out[BUF];
    size_t outlen, outpos;
} Conn;

static int served;

static void url_decode(char *s) {
    char *w = s;
    for (; *s; s++) {
        if (*s == '+') *w++ = ' ';
        else if (*s == '%' && s[1] && s[2]) {
            char hex[3] = {s[1], s[2], 0};
            char *end;
            long v = strtol(hex, &end, 16);
            if (*end == '\0') { *w++ = (char)v; s += 2; } else *w++ = *s;
        } else *w++ = *s;
    }
    *w = '\0';
}

static void respond(Conn *c, int status, const char *reason, const char *body) {
    int n = snprintf(c->out, BUF, "HTTP/1.0 %d %s\r\nContent-Type: text/plain\r\n"
                     "Content-Length: %zu\r\nConnection: close\r\n\r\n%s",
                     status, reason, strlen(body), body);
    c->outlen = n < 0 ? 0 : (size_t)n < BUF ? (size_t)n : BUF - 1;
    c->outpos = 0;
}

static void handle_request(Conn *c) {
    char method[8], target[256], version[16], body[512];
    char *eol = strstr(c->in, "\r\n");
    if (eol) *eol = '\0';
    if (sscanf(c->in, "%7s %255s %15s", method, target, version) != 3 ||
        strncmp(version, "HTTP/1.", 7) != 0 || target[0] != '/') {
        respond(c, 400, "Bad Request", "malformed request line\n");
        return;
    }
    if (strcmp(method, "GET") != 0) {
        respond(c, 405, "Method Not Allowed", "only GET is supported\n");
        return;
    }
    served++;
    char *query = strchr(target, '?');
    if (query) *query++ = '\0';
    if (strcmp(target, "/") == 0) {
        respond(c, 200, "OK", "Welcome to tiny-httpd\n");
    } else if (strcmp(target, "/hello") == 0) {
        const char *name = "world";
        if (query && strncmp(query, "name=", 5) == 0) { url_decode(query + 5); name = query + 5; }
        snprintf(body, sizeof body, "Hello, %s!\n", name);
        respond(c, 200, "OK", body);
    } else if (strcmp(target, "/stats") == 0) {
        snprintf(body, sizeof body, "requests served: %d\n", served);
        respond(c, 200, "OK", body);
    } else {
        respond(c, 404, "Not Found", "no such page\n");
    }
}

static int serve(int lfd, int max_conns) {
    Conn *conns = calloc(MAX_CONNS, sizeof *conns);
    struct pollfd pfd[MAX_CONNS + 1];
    int nconn = 0, accepted = 0;
    if (!conns) return -1;
    while (accepted < max_conns || nconn > 0) {
        pfd[0] = (struct pollfd){lfd, accepted < max_conns && nconn < MAX_CONNS ? POLLIN : 0, 0};
        for (int i = 0; i < nconn; i++)
            pfd[i + 1] = (struct pollfd){conns[i].fd, conns[i].outlen ? POLLOUT : POLLIN, 0};
        if (poll(pfd, (nfds_t)nconn + 1, 5000) <= 0) break;
        for (int i = nconn - 1; i >= 0; i--) {
            Conn *c = &conns[i];
            short ev = pfd[i + 1].revents;
            int done = 0;
            if (ev == 0) continue;
            if (!c->outlen && (ev & (POLLIN | POLLHUP | POLLERR))) {
                ssize_t r = recv(c->fd, c->in + c->inlen, BUF - 1 - c->inlen, 0);
                if (r > 0) {
                    c->inlen += (size_t)r;
                    c->in[c->inlen] = '\0';
                    if (strstr(c->in, "\r\n\r\n")) handle_request(c);
                    else if (c->inlen == BUF - 1) respond(c, 431, "Request Header Fields Too Large", "too long\n");
                } else if (r == 0 || (errno != EAGAIN && errno != EINTR)) {
                    if (c->inlen) handle_request(c); else done = 1;
                }
            } else if (c->outlen && (ev & POLLOUT)) {
                ssize_t w = send(c->fd, c->out + c->outpos, c->outlen - c->outpos, MSG_NOSIGNAL);
                if (w > 0) c->outpos += (size_t)w;
                if (w < 0 && errno != EAGAIN && errno != EINTR) done = 1;
                if (c->outpos == c->outlen) done = 1;
            } else if (ev & (POLLHUP | POLLERR)) {
                done = 1;
            }
            if (done) {
                close(c->fd);
                conns[i] = conns[--nconn];
            }
        }
        if (pfd[0].revents & POLLIN) {
            int fd = accept(lfd, NULL, NULL);
            if (fd >= 0) {
                fcntl(fd, F_SETFL, O_NONBLOCK);
                memset(&conns[nconn], 0, sizeof conns[nconn]);
                conns[nconn++].fd = fd;
                accepted++;
            }
        }
    }
    free(conns);
    return 0;
}

static int connect_to(unsigned short port) {
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    struct sockaddr_in a = {0};
    a.sin_family = AF_INET;
    a.sin_port = htons(port);
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (fd < 0 || connect(fd, (struct sockaddr *)&a, sizeof a) < 0) { perror("connect"); exit(1); }
    return fd;
}

static void send_str(int fd, const char *s) {
    size_t n = strlen(s), off = 0;
    while (off < n) {
        ssize_t w = send(fd, s + off, n - off, MSG_NOSIGNAL);
        if (w <= 0) return;
        off += (size_t)w;
    }
}

static void read_and_print(int fd, const char *label) {
    char buf[BUF];
    size_t n = 0;
    ssize_t r;
    while (n < sizeof buf - 1 && (r = recv(fd, buf + n, sizeof buf - 1 - n, 0)) > 0) n += (size_t)r;
    buf[n] = '\0';
    close(fd);
    char *status_end = strstr(buf, "\r\n"), *body = strstr(buf, "\r\n\r\n");
    printf("%-34s -> %.*s | %s", label, status_end ? (int)(status_end - buf) : 0, buf,
           body ? body + 4 : "(no body)\n");
}

static void client(unsigned short port) {
    const char *reqs[] = {"GET / HTTP/1.0\r\n\r\n", "GET /hello?name=Ada+Lovelace HTTP/1.0\r\n\r\n",
                          "GET /nope HTTP/1.0\r\n\r\n", "POST / HTTP/1.0\r\n\r\n", "HELLO?\r\n\r\n"};
    for (int i = 0; i < 5; i++) {
        int fd = connect_to(port);
        send_str(fd, reqs[i]);
        char label[64];
        snprintf(label, sizeof label, "%.*s", (int)(strcspn(reqs[i], "\r")), reqs[i]);
        read_and_print(fd, label);
    }
    int slow = connect_to(port);
    send_str(slow, "GET /hello?name=slow%20client");
    int fast = connect_to(port);
    send_str(fast, "GET /stats HTTP/1.0\r\n\r\n");
    read_and_print(fast, "GET /stats (while another waits)");
    send_str(slow, " HTTP/1.0\r\n\r\n");
    read_and_print(slow, "GET /hello (sent in two pieces)");
}

int main(void) {
    int lfd = socket(AF_INET, SOCK_STREAM, 0);
    if (lfd < 0) { perror("socket"); return 1; }
    int one = 1;
    setsockopt(lfd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
    struct sockaddr_in addr = {0};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = 0;
    socklen_t len = sizeof addr;
    if (bind(lfd, (struct sockaddr *)&addr, sizeof addr) < 0 || listen(lfd, 16) < 0 ||
        getsockname(lfd, (struct sockaddr *)&addr, &len) < 0) {
        perror("bind/listen");
        return 1;
    }
    unsigned short port = ntohs(addr.sin_port);
    fflush(stdout);
    pid_t pid = fork();
    if (pid < 0) { perror("fork"); return 1; }
    if (pid == 0) {
        close(lfd);
        client(port);
        fflush(stdout);
        _exit(0);
    }
    serve(lfd, 7);
    close(lfd);
    waitpid(pid, NULL, 0);
    printf("server: handled 7 connections, %d of them GET requests\n", served);
    return 0;
}
```
- **L1–L12** POSIX networking headers: sockets, address structures, byte-order conversions and `poll`.
- **L14–L23** Each connection is a state machine: its socket, an input buffer that accumulates the request across reads, and an output buffer with a position, because a response may also take several sends.
- **L25** The count of GET requests handled, reported by `/stats`.
- **L27–L39** In-place URL decoding: `+` becomes a space and `%XX` a byte. The decoded string is never longer than the input, so writing behind the read pointer is safe. Malformed escapes are copied literally instead of being trusted.
- **L41–L47** Format a complete HTTP/1.0 response into the connection's output buffer, with a correct `Content-Length` and `Connection: close` (one request per connection keeps the state machine simple). Truncation is handled by clamping the length.
- **L49–L57** Parse the request line with **bounded** `%7s`, `%255s` and `%15s` conversions (contrast the unbounded `%s` from the exercise) and reject anything that isn't `METHOD /target HTTP/1.x`.
- **L58–L61** Only GET is supported.
- **L62–L77** Routing: split the target at `?`, then match paths. `/hello` decodes its `name` parameter; the response body is built with a bounded `snprintf`.
- **L80–L89** The event loop. Each iteration rebuilds the `pollfd` array: slot 0 is the listening socket (watched only while more connections are expected and there's room), and each connection is watched for `POLLIN` while reading its request and `POLLOUT` once a response is ready. `poll` sleeps until something happens (with a 5-second safety timeout).
- **L90–L94** Visit connections in reverse order, so that removing one by swapping in the last entry never skips an unvisited connection.
- **L95–L104** Readable: append what arrived and check for the end of the headers, `\r\n\r\n`. A request that fills the buffer without ending gets an error response. `recv` returning 0 means the client closed its side; whatever arrived is handled, or the connection is simply dropped.
- **L105–L109** Writable: send as much of the response as the socket accepts now; `MSG_NOSIGNAL` avoids `SIGPIPE`. When everything is sent, the connection is done.
- **L110–L116** A hang-up or error also ends the connection; the descriptor is closed and the slot reused.
- **L118–L126** Accept new connections **after** processing the existing ones, so the `pollfd` array and the connection table always line up. New sockets are made non-blocking, so a later `recv` or `send` can never stall the loop.
- **L132–L140** Client side: connect to 127.0.0.1 on the given port, converting with `htons`/`htonl`.
- **L142–L149** The client's own send loop (§24.2).
- **L151–L161** Read the whole response until the server closes, then print the status line and body.
- **L163–L172** Five sequential requests: success, URL decoding, 404, 405 and 400.
- **L173–L179** The concurrency test. The "slow" connection sends **half** a request and stops. While the server holds that incomplete request in its buffer, a second connection asks for `/stats` and gets its answer immediately — the event loop isn't stuck waiting. Then the slow client sends the rest, and its request completes. A blocking, one-client-at-a-time server would deadlock here.
- **L182–L197** Server setup: create a TCP socket, allow address reuse, bind to 127.0.0.1 on port 0 (the kernel picks a free port, so the program never clashes with anything), listen, and read the chosen port back with `getsockname`.
- **L198–L206** Fork: the child becomes the client and exits with `_exit`; flushing first avoids duplicated output.
- **L207–L211** The parent runs the server for exactly seven connections, then reaps the client and prints a summary. Only the client prints during the run, so the output order is deterministic.

The output:

```text
GET / HTTP/1.0                     -> HTTP/1.0 200 OK | Welcome to tiny-httpd
GET /hello?name=Ada+Lovelace HTTP/1.0 -> HTTP/1.0 200 OK | Hello, Ada Lovelace!
GET /nope HTTP/1.0                 -> HTTP/1.0 404 Not Found | no such page
POST / HTTP/1.0                    -> HTTP/1.0 405 Method Not Allowed | only GET is supported
HELLO?                             -> HTTP/1.0 400 Bad Request | malformed request line
GET /stats (while another waits)   -> HTTP/1.0 200 OK | requests served: 4
GET /hello (sent in two pieces)    -> HTTP/1.0 200 OK | Hello, slow client!
server: handled 7 connections, 5 of them GET requests
```

Try it with real tools while the server runs: change `serve(lfd, 7)` to loop forever, print the port, and use `curl -v http://127.0.0.1:PORT/hello?name=you`.
:::
