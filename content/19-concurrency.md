---
title: Concurrency with Threads and Atomics
part: Part IV · Systems and Expert
focus: ★★☆ Advanced
time: 11 h
summary: Running code in parallel with POSIX threads — creating, joining and passing data to threads; how much speed-up to expect (Amdahl's law); data races and why counter++ is not atomic; mutexes, critical sections and deadlock avoidance with lock ordering; condition variables and the producer–consumer pattern; C11 atomics, memory orders and compare-and-swap loops; ThreadSanitizer. Project: a reusable thread pool that renders the Mandelbrot set in parallel and verifies the result against a sequential run.
---

Modern CPUs have many cores, and a single-threaded program uses one of them. **Threads** let one process run several flows of control at once, sharing the same memory. That sharing is both the power and the danger of threads: it makes communication cheap, but any unsynchronised access to shared data is a **data race** — undefined behaviour that produces wrong results only sometimes, on some machines, under some loads. Compile examples with `-pthread`.

## 19.1 Creating and joining threads

`pthread_create(&tid, NULL, fn, arg)` starts a new thread running `fn(arg)`; `pthread_join(tid, &ret)` waits for it to finish and collects its return value. All threads share globals and the heap, but each has its **own stack** — so each thread's local variables are private:

:::mem Each thread gets its own stack; the heap and globals are shared
```c
#include <pthread.h>
#include <stdio.h>

static long results[2];

static void *worker(void *arg) {
    int id = *(int *)arg;
    long sum = 0;
    for (int i = 1; i <= 100; i++) sum += i * (id + 1);
    results[id] = sum;
    return NULL;
}

int main(void) {
    pthread_t t[2];
    int ids[2] = {0, 1};
    for (int k = 0; k < 2; k++) pthread_create(&t[k], NULL, worker, &ids[k]);
    for (int k = 0; k < 2; k++) pthread_join(t[k], NULL);
    printf("%ld %ld\n", results[0], results[1]);
    return 0;
}
```
@ 16 | main creates two threads, passing each a pointer to its own id. Both start running worker concurrently
stack main
  t : pthread_t[2] = T1 | T2 *
  ids : int[2] = 0 | 1
stack worker_T1
  arg : void* -> main.ids[0] *
  id : int = 0 *
  sum : long = 0
stack worker_T2
  arg : void* -> main.ids[1] *
  id : int = 1 *
  sum : long = 0
static
  results : long[2] = 0 | 0
@ 9 | each thread has its OWN sum on its OWN stack — no interference. Each writes a DIFFERENT element of the shared array
stack main
  t : pthread_t[2] = T1 | T2
  ids : int[2] = 0 | 1
stack worker_T1
  arg : void* -> main.ids[0]
  id : int = 0
  sum : long = 5050 *
stack worker_T2
  arg : void* -> main.ids[1]
  id : int = 1
  sum : long = 10100 *
static
  results : long[2] = 5050 | 10100 *
@ 17 | pthread_join waits for both; their stacks are gone. main can now safely read the results
stack main
  t : pthread_t[2] = T1 | T2
  ids : int[2] = 0 | 1
static
  results : long[2] = 5050 | 10100
:::

:::warn Passing arguments to threads
Never pass `&i` of a loop variable to several threads: the loop changes `i` while the threads are starting, so they may all see the same value. Give each thread its own argument (an array element or a malloc'd struct) that lives until the thread is done with it.
:::

How much faster can threads make a program? Only the parallel part speeds up — **Amdahl's law**:

:::widget amdahl p=90 n=8
:::

:::quiz single
Two threads each declare a local variable `int i`. What is true?
- [ ] They share one `i` because they run the same function
- [x] Each thread has its own `i` on its own stack
- [ ] It's a data race
- [ ] It doesn't compile
> Locals live on the calling thread's stack; only globals, statics and heap memory are shared.
:::

:::quiz multi
Which statements about Amdahl's law are true?
- [x] If 25% of the run time is serial, no number of threads can give more than a 4× speedup
- [x] Reducing the serial fraction can matter more than adding cores
- [ ] With 8 threads every program runs 8× faster
- [x] Synchronisation overhead effectively adds to the serial fraction
> Locks that serialise threads count as serial time.
:::

:::exercise Parallel array sum
Write `long long parallel_sum(const int *a, size_t n, int nthreads)` that splits `a` into `nthreads` contiguous chunks, sums each chunk in its own thread, joins them and adds the partial sums. Chunks must cover **every** element even when n isn't divisible by `nthreads` (1 ≤ nthreads ≤ 16). Each thread writes only its own result slot.
```c starter
#include <pthread.h>
#include <stddef.h>

typedef struct { const int *a; size_t lo, hi; long long sum; } Job;

static void *sum_job(void *p) {
    Job *j = p;
    for (size_t i = j->lo; i < j->hi; i++) j->sum += j->a[i];
    return NULL;
}

long long parallel_sum(const int *a, size_t n, int nthreads) {
    Job jobs[16];
    pthread_t t[16];
    size_t chunk = n / nthreads;
    for (int k = 0; k < nthreads; k++) {
        jobs[k] = (Job){a, k * chunk, (k + 1) * chunk, 0};
        pthread_create(&t[k], NULL, sum_job, &jobs[k]);
    }
    long long total = 0;
    for (int k = 0; k < nthreads; k++) { pthread_join(t[k], NULL); total += jobs[k].sum; }
    return total;
}
```
```c solution
#include <pthread.h>
#include <stddef.h>

typedef struct { const int *a; size_t lo, hi; long long sum; } Job;

static void *sum_job(void *p) {
    Job *j = p;
    long long s = 0;
    for (size_t i = j->lo; i < j->hi; i++)
        s += j->a[i];
    j->sum = s;
    return NULL;
}

long long parallel_sum(const int *a, size_t n, int nthreads) {
    Job jobs[16];
    pthread_t t[16];
    int started = 0;
    for (int k = 0; k < nthreads; k++) {
        size_t lo = n * (size_t)k / (size_t)nthreads;
        size_t hi = n * (size_t)(k + 1) / (size_t)nthreads;
        jobs[k] = (Job){a, lo, hi, 0};
        if (pthread_create(&t[k], NULL, sum_job, &jobs[k]) != 0) {
            sum_job(&jobs[k]);
            continue;
        }
        started |= 1 << k;
    }
    long long total = 0;
    for (int k = 0; k < nthreads; k++) {
        if (started & (1 << k))
            pthread_join(t[k], NULL);
        total += jobs[k].sum;
    }
    return total;
}
```
```c tests
#include <stdlib.h>
int main(void) {
    int a[1003];
    long long expect = 0;
    for (int i = 0; i < 1003; i++) { a[i] = i % 17 - 5; expect += a[i]; }
    CHECK(parallel_sum(a, 1003, 1) == expect);
    CHECK(parallel_sum(a, 1003, 4) == expect);
    CHECK(parallel_sum(a, 1003, 7) == expect);
    CHECK(parallel_sum(a, 1003, 16) == expect);
    CHECK(parallel_sum(a, 3, 8) == a[0] + a[1] + a[2]);
    CHECK(parallel_sum(a, 0, 4) == 0);
    return CM_DONE();
}
```
- **L6–L12** Each worker sums into a **local** variable and writes its slot once at the end. Writing `j->sum += …` on every iteration would also be correct (each thread has its own Job), but slots of adjacent jobs share cache lines, and repeated writes to them from different cores cause **false sharing** — the line bounces between cores.
- **L18** A bitmask of the threads that were actually started.
- **L20–L22** Chunk boundaries `n·k/T` and `n·(k+1)/T` tile `[0, n)` exactly, with chunk sizes differing by at most one. The starter used `k * (n / T)`, which drops the last `n % T` elements (and gives every thread an empty chunk when n < T).
- **L23–L26** If a thread can't be created, do that chunk's work right here rather than losing it.
- **L29–L35** Join only the threads that exist, and add each partial sum. Reading `jobs[k].sum` after `pthread_join` is safe: joining guarantees that everything the thread wrote is visible.
:::

## 19.2 Data races

`counter++` looks like one operation, but it compiles to **load, add, store**. If two threads interleave those steps, one increment is lost:

:::figure A lost update. Both threads read 41 before either writes, so two increments produce 42 instead of 43. With millions of increments, a large fraction can be lost
<svg class="dg" viewBox="0 0 680 230" width="680" role="img">
<text x="140" y="22" text-anchor="middle" class="b">Thread A</text><text x="540" y="22" text-anchor="middle" class="b">Thread B</text>
<text x="340" y="22" text-anchor="middle" class="b">counter (memory)</text>
<g class="mono sm">
<rect class="box" x="60" y="40" width="160" height="28" rx="4"/><text x="140" y="59" text-anchor="middle">load  r = 41</text>
<rect class="box" x="460" y="80" width="160" height="28" rx="4"/><text x="540" y="99" text-anchor="middle">load  r = 41</text>
<rect class="box" x="60" y="120" width="160" height="28" rx="4"/><text x="140" y="139" text-anchor="middle">add   r = 42</text>
<rect class="boxa" x="60" y="160" width="160" height="28" rx="4"/><text x="140" y="179" text-anchor="middle">store 42</text>
<rect class="box" x="460" y="120" width="160" height="28" rx="4"/><text x="540" y="139" text-anchor="middle">add   r = 42</text>
<rect class="boxr" x="460" y="190" width="160" height="28" rx="4"/><text x="540" y="209" text-anchor="middle">store 42</text>
<rect class="boxw" x="300" y="40" width="80" height="28"/><text x="340" y="59" text-anchor="middle">41</text>
<rect class="boxw" x="300" y="160" width="80" height="28"/><text x="340" y="179" text-anchor="middle">42</text>
<rect class="boxr" x="300" y="190" width="80" height="28"/><text x="340" y="209" text-anchor="middle">42 ✗</text>
</g>
<text x="20" y="225" class="sm t-mut">time ↓</text>
<text x="390" y="150" class="sm t-bad">B's store overwrites A's</text>
</svg>
:::

```c
#include <pthread.h>
#include <stdio.h>

static long counter;                     /* shared, unprotected */

static void *bump(void *arg) {
    (void)arg;
    for (int i = 0; i < 200000; i++)
        counter++;                       /* DATA RACE */
    return NULL;
}

int main(void) {
    pthread_t a, b;
    pthread_create(&a, NULL, bump, NULL);
    pthread_create(&b, NULL, bump, NULL);
    pthread_join(a, NULL);
    pthread_join(b, NULL);
    printf("expected 400000, got %ld\n", counter);
    return 0;
}
```

Run it a few times: the result is usually wrong, and differs from run to run. Formally, a data race — two threads accessing the same memory location concurrently, at least one of them writing, without synchronisation — is **undefined behaviour**: the compiler may even keep `counter` in a register for the whole loop. **ThreadSanitizer** (`-fsanitize=thread`, which can't be combined with ASan) detects races at run time and prints both conflicting accesses.

:::quiz single
Why can't you fix the race by declaring `counter` as `volatile long`?
- [ ] `volatile` is not allowed on globals
- [x] `volatile` only stops the compiler from caching the value; the load-add-store sequence is still not atomic, so updates are still lost
- [ ] `volatile` makes the program slower but correct
- [ ] It does fix it
> `volatile` is for memory-mapped hardware and signal handlers, not for thread synchronisation.
:::

:::quiz multi
Which situations are data races?
- [x] Two threads write the same global without a lock
- [x] One thread writes a variable while another reads it, with no synchronisation
- [ ] Two threads only read the same constant table
- [ ] Two threads write different elements of the same array
> Concurrent reads are fine, and different elements are different memory locations (though possibly false sharing).
:::

:::exercise A race-free parallel histogram
Write `void parallel_histogram(const unsigned char *data, size_t n, int nthreads, long hist[256])` that counts how often each byte value occurs, using `nthreads` threads (1 ≤ nthreads ≤ 8). Avoid the race the obvious way: each thread fills its **own private** 256-entry histogram, and the main thread adds them up after joining. `hist` may contain garbage on entry.
```c starter
#include <pthread.h>
#include <stddef.h>

typedef struct { const unsigned char *d; size_t lo, hi; long *hist; } HJob;

static void *count_part(void *p) {
    HJob *j = p;
    for (size_t i = j->lo; i < j->hi; i++) j->hist[j->d[i]]++;
    return NULL;
}

void parallel_histogram(const unsigned char *data, size_t n, int nthreads, long hist[256]) {
    pthread_t t[8];
    HJob jobs[8];
    for (int k = 0; k < nthreads; k++) {
        jobs[k] = (HJob){data, n * k / nthreads, n * (k + 1) / nthreads, hist};
        pthread_create(&t[k], NULL, count_part, &jobs[k]);
    }
    for (int k = 0; k < nthreads; k++) pthread_join(t[k], NULL);
}
```
```c solution
#include <pthread.h>
#include <stddef.h>

typedef struct { const unsigned char *d; size_t lo, hi; long local[256]; } HJob;

static void *count_part(void *p) {
    HJob *j = p;
    for (int v = 0; v < 256; v++)
        j->local[v] = 0;
    for (size_t i = j->lo; i < j->hi; i++)
        j->local[j->d[i]]++;
    return NULL;
}

void parallel_histogram(const unsigned char *data, size_t n, int nthreads, long hist[256]) {
    pthread_t t[8];
    HJob jobs[8];
    for (int k = 0; k < nthreads; k++) {
        jobs[k].d = data;
        jobs[k].lo = n * (size_t)k / (size_t)nthreads;
        jobs[k].hi = n * (size_t)(k + 1) / (size_t)nthreads;
        if (pthread_create(&t[k], NULL, count_part, &jobs[k]) != 0) {
            count_part(&jobs[k]);
            t[k] = pthread_self();
        }
    }
    for (int v = 0; v < 256; v++)
        hist[v] = 0;
    for (int k = 0; k < nthreads; k++) {
        if (!pthread_equal(t[k], pthread_self()))
            pthread_join(t[k], NULL);
        for (int v = 0; v < 256; v++)
            hist[v] += jobs[k].local[v];
    }
}
```
```c tests
#include <stdlib.h>
int main(void) {
    enum { N = 300000 };
    unsigned char *d = malloc(N);
    long expect[256] = {0}, h[256];
    unsigned s = 1;
    for (int i = 0; i < N; i++) { s = s * 1103515245u + 12345u; d[i] = (unsigned char)((s >> 16) % 7); expect[d[i]]++; }
    for (int nt = 1; nt <= 8; nt *= 2) {
        for (int v = 0; v < 256; v++) h[v] = 12345;
        parallel_histogram(d, N, nt, h);
        int ok = 1;
        for (int v = 0; v < 256; v++) if (h[v] != expect[v]) ok = 0;
        CHECK(ok);
    }
    free(d);
    return CM_DONE();
}
```
- **L4** Each job carries its own private `local` histogram instead of a pointer to the shared one.
- **L6–L13** The worker zeroes and fills only its own array, so no other thread ever touches that memory: **no race, and no locking needed**. The starter had every thread doing `hist[x]++` on the same array — the lost-update race from the figure, 256 times over — and it never cleared `hist`.
- **L18–L21** Contiguous chunks, as in the parallel sum.
- **L22–L25** If thread creation fails, count that chunk in the main thread and mark the slot with our own id, so we know not to join it.
- **L27–L28** Clear the output, which may contain garbage.
- **L29–L34** Join each worker, then merge its private counts. After `pthread_join`, the joined thread's writes are guaranteed to be visible. The merge costs 256 × T additions — negligible next to n.
:::

## 19.3 Mutexes

A **mutex** (mutual exclusion lock) makes a block of code — a **critical section** — run in only one thread at a time. `pthread_mutex_lock` waits until the lock is free and takes it; `pthread_mutex_unlock` releases it. Locking and unlocking also act as **memory barriers**: everything written before the unlock is visible to the next thread that locks the same mutex.

```c
#include <pthread.h>
#include <stdio.h>

static long counter;
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

static void *bump(void *arg) {
    (void)arg;
    for (int i = 0; i < 200000; i++) {
        pthread_mutex_lock(&lock);
        counter++;                       /* critical section */
        pthread_mutex_unlock(&lock);
    }
    return NULL;
}

int main(void) {
    pthread_t t[4];
    for (int k = 0; k < 4; k++) pthread_create(&t[k], NULL, bump, NULL);
    for (int k = 0; k < 4; k++) pthread_join(t[k], NULL);
    printf("expected 800000, got %ld\n", counter);
    return 0;
}
```

Correct, but each increment now pays for a lock — locking 800 000 times can be slower than one thread doing all the work. Keep critical sections **short**, and better still, give each thread **private** data and combine at the end (as in the parallel sum).

**Deadlock** happens when threads wait for each other in a cycle — A holds lock 1 and wants lock 2, while B holds lock 2 and wants lock 1:

:::figure A deadlock cycle. Neither thread can proceed, and neither will ever release what it holds. The standard prevention: every thread acquires locks in the same global order (for example by account id or address)
<svg class="dg" viewBox="0 0 680 200" width="680" role="img">
<defs><marker id="ah191" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker>
<marker id="ah192" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fM"/></marker></defs>
<rect class="boxa" x="60" y="30" width="150" height="44" rx="8"/><text x="135" y="57" text-anchor="middle" class="b">Thread A</text>
<rect class="boxa" x="470" y="130" width="150" height="44" rx="8"/><text x="545" y="157" text-anchor="middle" class="b">Thread B</text>
<rect class="boxw" x="60" y="130" width="150" height="44" rx="8"/><text x="135" y="157" text-anchor="middle" class="mono">lock 1</text>
<rect class="boxw" x="470" y="30" width="150" height="44" rx="8"/><text x="545" y="57" text-anchor="middle" class="mono">lock 2</text>
<line class="ln2" x1="135" y1="130" x2="135" y2="78" marker-end="url(#ah192)"/><text x="145" y="108" class="sm t-mut">held by</text>
<line class="ln2" x1="545" y1="74" x2="545" y2="126" marker-end="url(#ah192)"/><text x="555" y="104" class="sm t-mut">held by</text>
<line class="lnA" x1="210" y1="52" x2="466" y2="52" marker-end="url(#ah191)"/><text x="338" y="44" text-anchor="middle" class="sm t-bad">A waits for lock 2</text>
<line class="lnA" x1="470" y1="152" x2="214" y2="152" marker-end="url(#ah191)"/><text x="342" y="144" text-anchor="middle" class="sm t-bad">B waits for lock 1</text>
</svg>
:::

:::quiz single
Thread A runs `transfer(x, y)` locking x then y; thread B runs `transfer(y, x)` locking y then x. What can happen?
- [ ] Nothing: mutexes prevent all problems
- [x] Deadlock: each holds one lock and waits forever for the other
- [ ] A data race on the balances
- [ ] The second lock call fails with an error
> Fix it by always locking the account with the smaller id (or address) first.
:::

:::quiz multi
Which practices reduce the risk of deadlock?
- [x] Acquire multiple locks in a fixed global order
- [x] Never call unknown code (callbacks) while holding a lock
- [x] Hold locks for as short a time as possible
- [ ] Lock the same non-recursive mutex twice in one thread to be safe
> Re-locking a default mutex you already hold deadlocks with yourself.
:::

:::exercise Deadlock-free bank transfer
Implement `int transfer(Account *from, Account *to, long amount)`: move `amount` between two accounts atomically, returning 0, or −1 (changing nothing) if `from` has insufficient funds. Lock **both** accounts, always in increasing `id` order, so that opposite transfers can't deadlock. A transfer from an account to itself succeeds without changes (and must not lock the same mutex twice).
```c starter
#include <pthread.h>

typedef struct { pthread_mutex_t lock; long balance; int id; } Account;

int transfer(Account *from, Account *to, long amount) {
    from->balance -= amount;
    to->balance += amount;
    return 0;
}
```
```c solution
#include <pthread.h>

typedef struct { pthread_mutex_t lock; long balance; int id; } Account;

int transfer(Account *from, Account *to, long amount) {
    if (from == to)
        return 0;
    Account *first = from->id < to->id ? from : to;
    Account *second = from->id < to->id ? to : from;
    pthread_mutex_lock(&first->lock);
    pthread_mutex_lock(&second->lock);
    int rc = -1;
    if (from->balance >= amount) {
        from->balance -= amount;
        to->balance += amount;
        rc = 0;
    }
    pthread_mutex_unlock(&second->lock);
    pthread_mutex_unlock(&first->lock);
    return rc;
}
```
```c tests
#include <pthread.h>
static Account A = {PTHREAD_MUTEX_INITIALIZER, 1000, 1}, B = {PTHREAD_MUTEX_INITIALIZER, 1000, 2};
static void *ab(void *p) { (void)p; for (int i = 0; i < 20000; i++) transfer(&A, &B, 3); return NULL; }
static void *ba(void *p) { (void)p; for (int i = 0; i < 20000; i++) transfer(&B, &A, 2); return NULL; }
int main(void) {
    CHECK_INT(transfer(&A, &B, 5000), -1);
    CHECK(A.balance == 1000 && B.balance == 1000);
    CHECK_INT(transfer(&A, &A, 10), 0);
    pthread_t t1, t2;
    pthread_create(&t1, NULL, ab, NULL);
    pthread_create(&t2, NULL, ba, NULL);
    pthread_join(t1, NULL);
    pthread_join(t2, NULL);
    CHECK(A.balance + B.balance == 2000);
    CHECK(A.balance >= 0 && B.balance >= 0);
    return CM_DONE();
}
```
- **L6–L7** A self-transfer would lock the same mutex twice (a self-deadlock with default mutexes); it changes nothing anyway.
- **L8–L9** Decide the locking order by id, not by the roles from/to. Both `transfer(A, B)` and `transfer(B, A)` lock A first, so the cycle in the figure can't form.
- **L10–L11** Hold both locks: no other thread can see or modify either balance during the transfer.
- **L12–L17** Check and update inside the critical section. Checking the balance *before* locking would be a race: another transfer could spend the money in between (a "check-then-act" bug).
- **L18–L20** Unlock in the reverse order and report. The starter had no locks (the balances drift under concurrency) and no funds check.
:::

## 19.4 Condition variables: waiting for something to happen

A thread often needs to **wait until some condition holds** — "the queue is not empty", "all tasks are done". Spinning in a loop wastes a core. A **condition variable** lets a thread sleep until another thread signals that the condition may have changed. It's always used together with a mutex and a condition **re-checked in a loop**:

```c norun
pthread_mutex_lock(&m);
while (!condition)                 /* while, not if: wake-ups can be spurious, */
    pthread_cond_wait(&cv, &m);    /* and another thread may get there first   */
/* ... condition is true and we hold the mutex ... */
pthread_mutex_unlock(&m);

/* in the thread that makes the condition true: */
pthread_mutex_lock(&m);
condition = 1;
pthread_cond_signal(&cv);          /* wake one waiter (broadcast: all) */
pthread_mutex_unlock(&m);
```

`pthread_cond_wait` **atomically** releases the mutex and goes to sleep, then re-acquires the mutex before returning — so no signal can slip in between the check and the sleep. The classic application is the **bounded producer–consumer queue**:

:::figure A bounded blocking queue. Producers wait on not_full when the buffer is full; consumers wait on not_empty when it's empty. Each side signals the other after changing the count
<svg class="dg" viewBox="0 0 680 190" width="680" role="img">
<defs><marker id="ah193" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="fA"/></marker></defs>
<rect class="boxa" x="20" y="40" width="110" height="34" rx="6"/><text x="75" y="62" text-anchor="middle" class="sm b">producer 1</text>
<rect class="boxa" x="20" y="100" width="110" height="34" rx="6"/><text x="75" y="122" text-anchor="middle" class="sm b">producer 2</text>
<g class="mono sm">
<rect class="boxg" x="210" y="70" width="44" height="36"/><text x="232" y="93" text-anchor="middle">7</text>
<rect class="boxg" x="254" y="70" width="44" height="36"/><text x="276" y="93" text-anchor="middle">8</text>
<rect class="boxg" x="298" y="70" width="44" height="36"/><text x="320" y="93" text-anchor="middle">9</text>
<rect class="boxw" x="342" y="70" width="44" height="36"/>
<rect class="boxw" x="386" y="70" width="44" height="36"/>
</g>
<text x="320" y="60" text-anchor="middle" class="sm">mutex-protected ring buffer, count = 3 of 5</text>
<rect class="boxg" x="540" y="70" width="120" height="34" rx="6"/><text x="600" y="92" text-anchor="middle" class="sm b">consumer</text>
<line class="lnA" x1="130" y1="57" x2="206" y2="82" marker-end="url(#ah193)"/>
<line class="lnA" x1="130" y1="117" x2="206" y2="94" marker-end="url(#ah193)"/>
<line class="lnA" x1="430" y1="88" x2="536" y2="88" marker-end="url(#ah193)"/>
<text x="20" y="165" class="sm t-acc">put: while (count == CAP) wait(not_full); add; signal(not_empty)</text>
<text x="20" y="183" class="sm t-good">get: while (count == 0) wait(not_empty); remove; signal(not_full)</text>
</svg>
:::

:::quiz single
Why must `pthread_cond_wait` be called in a `while` loop rather than after an `if`?
- [ ] Because `if` doesn't compile with condition variables
- [x] Because wake-ups can be spurious, and another thread may change the condition between the signal and this thread re-acquiring the mutex
- [ ] To make the wait time out
- [ ] Because the signal is delivered twice
> Always re-check the predicate after waking.
:::

:::quiz multi
Which statements about condition variables are true?
- [x] `pthread_cond_wait` releases the mutex while sleeping and re-locks it before returning
- [x] A signal sent when no thread is waiting is lost — the shared state, not the signal, carries the information
- [x] `pthread_cond_broadcast` wakes all waiters
- [ ] A condition variable can be used without a mutex
> That's why the waiting loop checks a shared predicate protected by the mutex.
:::

:::exercise A bounded blocking queue
Implement `void bq_put(BQueue *q, int v)` (block while the queue holds `BQ_CAP` items) and `int bq_get(BQueue *q)` (block while empty) for the ring-buffer queue below, using the mutex and both condition variables. `bq_init` is provided.
```c starter
#include <pthread.h>

#define BQ_CAP 4
typedef struct {
    int buf[BQ_CAP]; int head, count;
    pthread_mutex_t m; pthread_cond_t not_full, not_empty;
} BQueue;

void bq_init(BQueue *q) {
    q->head = q->count = 0;
    pthread_mutex_init(&q->m, NULL);
    pthread_cond_init(&q->not_full, NULL);
    pthread_cond_init(&q->not_empty, NULL);
}

void bq_put(BQueue *q, int v) {
    pthread_mutex_lock(&q->m);
    if (q->count < BQ_CAP) {
        q->buf[(q->head + q->count) % BQ_CAP] = v;
        q->count++;
    }
    pthread_mutex_unlock(&q->m);
}

int bq_get(BQueue *q) {
    pthread_mutex_lock(&q->m);
    int v = 0;
    if (q->count > 0) {
        v = q->buf[q->head];
        q->head = (q->head + 1) % BQ_CAP;
        q->count--;
    }
    pthread_mutex_unlock(&q->m);
    return v;
}
```
```c solution
#include <pthread.h>

#define BQ_CAP 4
typedef struct {
    int buf[BQ_CAP]; int head, count;
    pthread_mutex_t m; pthread_cond_t not_full, not_empty;
} BQueue;

void bq_init(BQueue *q) {
    q->head = q->count = 0;
    pthread_mutex_init(&q->m, NULL);
    pthread_cond_init(&q->not_full, NULL);
    pthread_cond_init(&q->not_empty, NULL);
}

void bq_put(BQueue *q, int v) {
    pthread_mutex_lock(&q->m);
    while (q->count == BQ_CAP)
        pthread_cond_wait(&q->not_full, &q->m);
    q->buf[(q->head + q->count) % BQ_CAP] = v;
    q->count++;
    pthread_cond_signal(&q->not_empty);
    pthread_mutex_unlock(&q->m);
}

int bq_get(BQueue *q) {
    pthread_mutex_lock(&q->m);
    while (q->count == 0)
        pthread_cond_wait(&q->not_empty, &q->m);
    int v = q->buf[q->head];
    q->head = (q->head + 1) % BQ_CAP;
    q->count--;
    pthread_cond_signal(&q->not_full);
    pthread_mutex_unlock(&q->m);
    return v;
}
```
```c tests
#include <pthread.h>
static BQueue q;
static void *producer(void *p) {
    int base = *(int *)p;
    for (int i = 1; i <= 2000; i++) bq_put(&q, base + i);
    return NULL;
}
int main(void) {
    bq_init(&q);
    int b1 = 0, b2 = 100000;
    pthread_t p1, p2;
    pthread_create(&p1, NULL, producer, &b1);
    pthread_create(&p2, NULL, producer, &b2);
    long long sum = 0;
    int last1 = 0, last2 = 100000, ordered = 1;
    for (int i = 0; i < 4000; i++) {
        int v = bq_get(&q);
        sum += v;
        if (v < 100000) { if (v != last1 + 1) ordered = 0; last1 = v; }
        else { if (v != last2 + 1) ordered = 0; last2 = v; }
    }
    pthread_join(p1, NULL);
    pthread_join(p2, NULL);
    CHECK(sum == 2LL * 2001000 + 200000000LL);
    CHECK(ordered);
    CHECK_INT(q.count, 0);
    return CM_DONE();
}
```
- **L17–L19** Take the lock, then sleep while the queue is full. While waiting, the mutex is released so a consumer can make room; when `pthread_cond_wait` returns we hold the lock again and **re-check** the count — the loop handles spurious wake-ups and the case where another producer grabbed the free slot first.
- **L20–L21** Append at the logical end of the ring.
- **L22** There is now at least one item: wake one sleeping consumer, if any.
- **L23** Unlock. (Signalling before or after unlocking are both correct.)
- **L27–L35** The mirror image: wait while empty, remove from the head, signal `not_full`. The starter never waited: a full queue silently **dropped** items and an empty one returned a made-up 0, so the sum came out wrong. The test also checks that each producer's items arrive in order — a FIFO property.
:::

## 19.5 C11 atomics

For simple shared variables, a mutex is heavyweight. C11's `<stdatomic.h>` provides **atomic** types whose operations are indivisible and race-free, usually compiling to single lock-prefixed instructions:

```c
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>

static atomic_long counter;
static atomic_int ready;

static void *bump(void *arg) {
    (void)arg;
    for (int i = 0; i < 200000; i++)
        atomic_fetch_add_explicit(&counter, 1, memory_order_relaxed);
    return NULL;
}

int main(void) {
    pthread_t t[4];
    for (int k = 0; k < 4; k++) pthread_create(&t[k], NULL, bump, NULL);
    for (int k = 0; k < 4; k++) pthread_join(t[k], NULL);
    atomic_store(&ready, 1);
    printf("counter = %ld (always 800000), ready = %d\n", atomic_load(&counter), atomic_load(&ready));
    return 0;
}
```

**Memory order** says how an atomic operation orders the surrounding *non-atomic* memory accesses:

| Order | Guarantees | Typical use |
|---|---|---|
| `memory_order_relaxed` | atomicity only, no ordering of other accesses | counters, statistics |
| `memory_order_release` (store) + `memory_order_acquire` (load) | everything written before the release is visible after the matching acquire | publishing data: "fill the buffer, then set the ready flag" |
| `memory_order_seq_cst` (the default) | one global order of all seq_cst operations | when in doubt — simplest to reason about |

The universal building block of lock-free algorithms is **compare-and-swap** (CAS): `atomic_compare_exchange_weak(&obj, &expected, desired)` sets `obj` to `desired` only if it still equals `expected`; otherwise it loads the current value into `expected` and returns false, so you can retry. The exercise below builds a CAS loop.

:::quiz single
Two threads each run `atomic_fetch_add(&x, 1)` 1000 times on an `atomic_int x = 0`. What is the final value?
- [ ] Anywhere between 1000 and 2000
- [x] Exactly 2000
- [ ] 1000
- [ ] Undefined
> Each read-modify-write is indivisible, so no update is lost.
:::

:::quiz multi
Which statements about C11 atomics are true?
- [x] `atomic_compare_exchange_weak` may fail spuriously, so it's used in a loop
- [x] Release/acquire ordering is how one thread safely publishes data to another
- [x] Relaxed atomics are fine for a statistics counter read after all threads are joined
- [ ] Making every variable atomic makes any algorithm thread-safe
> Atomicity of individual operations doesn't make a *sequence* of operations atomic.
:::

:::exercise Atomic maximum with compare-and-swap
Write `void atomic_max(atomic_int *target, int value)` that atomically sets `*target` to `max(*target, value)`, correct when many threads call it concurrently. Use a CAS loop: load the current value; if it's already ≥ value, stop; otherwise try to swap in `value`, and retry if another thread changed it meanwhile.
```c starter
#include <stdatomic.h>

void atomic_max(atomic_int *target, int value) {
    atomic_store(target, value);
}
```
```c solution
#include <stdatomic.h>

void atomic_max(atomic_int *target, int value) {
    int cur = atomic_load(target);
    while (cur < value) {
        if (atomic_compare_exchange_weak(target, &cur, value))
            break;
    }
}
```
```c tests
#include <pthread.h>
#include <stdatomic.h>
static atomic_int best;
static void *worker(void *p) {
    int base = *(int *)p;
    for (int i = 0; i < 50000; i++) atomic_max(&best, (i * 7919 + base) % 100003);
    return NULL;
}
int main(void) {
    atomic_int x = 5;
    atomic_max(&x, 3); CHECK_INT(atomic_load(&x), 5);
    atomic_max(&x, 9); CHECK_INT(atomic_load(&x), 9);
    atomic_max(&x, -100); CHECK_INT(atomic_load(&x), 9);
    atomic_store(&best, 0);
    pthread_t t[4]; int b[4] = {0, 11, 222, 3333};
    for (int k = 0; k < 4; k++) pthread_create(&t[k], NULL, worker, &b[k]);
    for (int k = 0; k < 4; k++) pthread_join(t[k], NULL);
    int expect = 0;
    for (int k = 0; k < 4; k++) for (int i = 0; i < 50000; i++) { int v = (i * 7919 + b[k]) % 100003; if (v > expect) expect = v; }
    CHECK_INT(atomic_load(&best), expect);
    return CM_DONE();
}
```
- **L4** Read the current value once.
- **L5** If it's already at least `value`, there's nothing to do — and no write, so no contention.
- **L6–L7** Try to replace `cur` with `value`. CAS succeeds only if nobody changed the target since we read it. If it fails (another thread raised the value, or a spurious failure), it **writes the fresh value into `cur`**, and the loop re-checks `cur < value` — perhaps the other thread already stored something bigger and we can stop.
- The starter stored `value` unconditionally, lowering the maximum. A plain "load, compare, store" without CAS would be racy: two threads could both see 5, then store 7 and 9 in either order, losing the 9.
:::

## Module project: a thread pool rendering the Mandelbrot set

**Goal.** Creating a thread for each small task is expensive. A **thread pool** starts N worker threads once, and feeds them tasks through a shared queue protected by a mutex and condition variables. Build a reusable pool with this API:

```c norun
Pool *pool_create(int nthreads);
int   pool_submit(Pool *p, void (*fn)(void *), void *arg);
void  pool_wait(Pool *p);      /* block until every submitted task has finished */
void  pool_destroy(Pool *p);   /* stop the workers, join them, free everything */
```

Then use it to render the Mandelbrot set as ASCII art, one task per row, and check that the parallel image is **identical** to a sequential rendering.

:::answer Full solution with line-by-line explanation
```c
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct Task {
    void (*fn)(void *);
    void *arg;
    struct Task *next;
} Task;

typedef struct {
    pthread_mutex_t lock;
    pthread_cond_t has_work, all_done;
    Task *head, *tail;
    int pending;
    int stopping;
    int nthreads;
    pthread_t *threads;
} Pool;

static void *worker_main(void *arg) {
    Pool *p = arg;
    for (;;) {
        pthread_mutex_lock(&p->lock);
        while (p->head == NULL && !p->stopping)
            pthread_cond_wait(&p->has_work, &p->lock);
        if (p->head == NULL) {
            pthread_mutex_unlock(&p->lock);
            return NULL;
        }
        Task *t = p->head;
        p->head = t->next;
        if (p->head == NULL) p->tail = NULL;
        pthread_mutex_unlock(&p->lock);

        t->fn(t->arg);
        free(t);

        pthread_mutex_lock(&p->lock);
        if (--p->pending == 0)
            pthread_cond_broadcast(&p->all_done);
        pthread_mutex_unlock(&p->lock);
    }
}

static Pool *pool_create(int nthreads) {
    Pool *p = calloc(1, sizeof *p);
    if (!p) return NULL;
    p->threads = calloc((size_t)nthreads, sizeof *p->threads);
    if (!p->threads) { free(p); return NULL; }
    pthread_mutex_init(&p->lock, NULL);
    pthread_cond_init(&p->has_work, NULL);
    pthread_cond_init(&p->all_done, NULL);
    for (int i = 0; i < nthreads; i++) {
        if (pthread_create(&p->threads[i], NULL, worker_main, p) != 0) break;
        p->nthreads++;
    }
    return p;
}

static int pool_submit(Pool *p, void (*fn)(void *), void *arg) {
    Task *t = malloc(sizeof *t);
    if (!t) return -1;
    *t = (Task){fn, arg, NULL};
    pthread_mutex_lock(&p->lock);
    if (p->tail) p->tail->next = t; else p->head = t;
    p->tail = t;
    p->pending++;
    pthread_cond_signal(&p->has_work);
    pthread_mutex_unlock(&p->lock);
    return 0;
}

static void pool_wait(Pool *p) {
    pthread_mutex_lock(&p->lock);
    while (p->pending > 0)
        pthread_cond_wait(&p->all_done, &p->lock);
    pthread_mutex_unlock(&p->lock);
}

static void pool_destroy(Pool *p) {
    pthread_mutex_lock(&p->lock);
    p->stopping = 1;
    pthread_cond_broadcast(&p->has_work);
    pthread_mutex_unlock(&p->lock);
    for (int i = 0; i < p->nthreads; i++) pthread_join(p->threads[i], NULL);
    pthread_mutex_destroy(&p->lock);
    pthread_cond_destroy(&p->has_work);
    pthread_cond_destroy(&p->all_done);
    free(p->threads);
    free(p);
}

enum { COLS = 72, ROWS = 28, MAXIT = 400 };
static char image[ROWS][COLS + 1];
static long iters[ROWS];

typedef struct { int row; char (*img)[COLS + 1]; long *its; } RowJob;

static void render_row(void *arg) {
    RowJob *j = arg;
    const char *shade = " .:-=+*#%";
    double ci = -1.2 + 2.4 * j->row / (ROWS - 1);
    long total = 0;
    for (int c = 0; c < COLS; c++) {
        double cr = -2.1 + 2.8 * c / (COLS - 1);
        double x = 0, y = 0;
        int it = 0;
        while (it < MAXIT && x * x + y * y <= 4.0) {
            double xt = x * x - y * y + cr;
            y = 2 * x * y + ci;
            x = xt;
            it++;
        }
        total += it;
        int band = 0;
        while (band < 8 && (2 << band) <= it) band++;
        j->img[j->row][c] = it == MAXIT ? '@' : shade[band];
    }
    j->img[j->row][COLS] = '\0';
    j->its[j->row] = total;
}

int main(void) {
    static char seq[ROWS][COLS + 1];
    static long seq_its[ROWS];
    static RowJob jobs[ROWS];
    for (int r = 0; r < ROWS; r++) {
        RowJob j = {r, seq, seq_its};
        render_row(&j);
    }

    Pool *pool = pool_create(4);
    if (!pool) return 1;
    for (int r = 0; r < ROWS; r++) {
        jobs[r] = (RowJob){r, image, iters};
        if (pool_submit(pool, render_row, &jobs[r]) != 0) return 1;
    }
    pool_wait(pool);
    int threads = pool->nthreads;
    pool_destroy(pool);

    long total = 0;
    for (int r = 0; r < ROWS; r++) {
        puts(image[r]);
        total += iters[r];
    }
    int same = memcmp(image, seq, sizeof image) == 0 && memcmp(iters, seq_its, sizeof iters) == 0;
    printf("%d rows on %d worker threads, %ld iterations, parallel == sequential: %s\n",
           ROWS, threads, total, same ? "yes" : "NO");
    return same ? 0 : 1;
}
```
- **L6–L10** A task is a function pointer plus its argument — the generic "closure" of C (module 11) — linked into a FIFO queue.
- **L12–L20** The pool's shared state, all protected by `lock`:
  - `has_work` wakes idle workers;
  - `all_done` wakes `pool_wait`;
  - `pending` counts tasks submitted but not yet **finished** (queued or running);
  - `stopping` asks the workers to exit.
- **L22–L27** The worker loop: lock, then sleep while there's nothing to do and no shutdown request (re-checking in a `while`, §19.4).
- **L28–L31** Woken with an empty queue means shutdown: exit the thread. Workers drain any remaining tasks before stopping, because they only exit when the queue is empty.
- **L32–L35** Dequeue the head task, and **release the lock before running it**. Running tasks while holding the lock would serialise all the workers, and a task that called `pool_submit` would deadlock.
- **L37–L38** Run the task and free its node.
- **L40–L43** Mark it finished. The last one to finish wakes everyone waiting in `pool_wait`. A broadcast is used because there may be several waiters.
- **L47–L60** Create the pool: zeroed memory (`calloc`), the synchronisation objects, then the threads. If a `pthread_create` fails, keep the threads that did start — a smaller pool still works.
- **L62–L73** Submit: allocate the task outside the lock (keep critical sections short), then append to the queue, count it as pending and wake **one** idle worker.
- **L75–L80** Wait until the pending count drops to zero — the same predicate-in-a-loop pattern.
- **L82–L93** Shut down: set `stopping` and broadcast so that **every** sleeping worker wakes up, sees the flag and exits. Join them all before destroying the synchronisation objects and freeing memory — destroying a mutex that a thread might still use would be undefined behaviour.
- **L95–L99** The image: 28 rows of 72 characters, plus per-row iteration counts. A `RowJob` names a row and the buffers to write into, so the same function can render into either image.
- **L101–L123** Render one row: map each column to a point c = cr + i·ci of the complex plane and iterate z ← z² + c until |z| > 2 or `MAXIT` iterations. Points that never escape are in the Mandelbrot set (`'@'`); others are shaded by the power-of-two band of their escape time (L117–L118). Each task writes **only its own row** of the shared arrays, so tasks need no locking at all — the best kind of parallelism.
- **L126–L132** The sequential reference rendering, into separate buffers.
- **L134–L142** The parallel rendering: create a 4-thread pool, submit one task per row (each with its own `RowJob` that lives until the end), wait, and destroy the pool. After `pool_wait` returns, everything the tasks wrote is visible to main, because `pending` was decremented under the same mutex that `pool_wait` locks.
- **L144–L152** Print the image and compare it byte for byte with the sequential version. Floating-point results are identical because each row is computed by the same code in the same order, whichever thread runs it.
:::
