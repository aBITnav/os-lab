(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#60a5fa', '#f472b6', '#2dd4bf'];

  function prep(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width || 620));
    const h = Math.max(150, Math.round(rect.height || 240));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  let activeTab = 'cpu';

  // =========================================================================
  // TAB 1: CPU SCHEDULER & LINUX CFS LAB
  // =========================================================================
  const defaultProcs = () => [
    { pid: 'P1', arrival: 0, burst: 8, priority: 2, nice: 0 },
    { pid: 'P2', arrival: 1, burst: 4, priority: 1, nice: -5 },
    { pid: 'P3', arrival: 2, burst: 9, priority: 3, nice: 5 },
    { pid: 'P4', arrival: 3, burst: 5, priority: 2, nice: 0 },
    { pid: 'P5', arrival: 5, burst: 2, priority: 1, nice: -2 },
  ];
  let cpuProcs = defaultProcs();
  let cpuAnimTick = 999;
  let cpuAnimTimer = null;

  function appendSlice(g, pid, t) {
    if (g.length && g[g.length - 1].pid === pid && g[g.length - 1].end === t) g[g.length - 1].end = t + 1;
    else g.push({ pid, start: t, end: t + 1 });
  }

  function simulateCPU(policy, procs, quantum = 3) {
    const n = procs.length;
    const rem = procs.map((p) => p.burst);
    const first = Array(n).fill(-1);
    const fin = Array(n).fill(0);
    const gantt = [];
    let t = 0, done = 0;

    if (policy === 'FCFS') {
      const idx = [...Array(n).keys()].sort((a, b) => procs[a].arrival - procs[b].arrival || a - b);
      for (const i of idx) {
        if (t < procs[i].arrival) { gantt.push({ pid: 'IDLE', start: t, end: procs[i].arrival }); t = procs[i].arrival; }
        first[i] = t;
        gantt.push({ pid: procs[i].pid, start: t, end: t + procs[i].burst });
        t += procs[i].burst; fin[i] = t;
      }
    } else if (policy === 'SJF') {
      const finished = Array(n).fill(false);
      while (done < n) {
        let best = -1;
        for (let i = 0; i < n; i++) {
          if (!finished[i] && procs[i].arrival <= t) {
            if (best === -1 || procs[i].burst < procs[best].burst) best = i;
          }
        }
        if (best === -1) { appendSlice(gantt, 'IDLE', t++); continue; }
        first[best] = t;
        gantt.push({ pid: procs[best].pid, start: t, end: t + procs[best].burst });
        t += procs[best].burst; fin[best] = t; finished[best] = true; done++;
      }
    } else if (policy === 'SRTF') {
      while (done < n) {
        let best = -1;
        for (let i = 0; i < n; i++) {
          if (rem[i] > 0 && procs[i].arrival <= t && (best === -1 || rem[i] < rem[best])) best = i;
        }
        if (best === -1) { appendSlice(gantt, 'IDLE', t++); continue; }
        if (first[best] === -1) first[best] = t;
        appendSlice(gantt, procs[best].pid, t++);
        if (--rem[best] === 0) { fin[best] = t; done++; }
      }
    } else if (policy === 'RR') {
      const q = [], enq = Array(n).fill(false);
      const admit = (now) => { for (let i = 0; i < n; i++) if (!enq[i] && procs[i].arrival <= now) { q.push(i); enq[i] = true; } };
      admit(0);
      while (done < n) {
        if (!q.length) { appendSlice(gantt, 'IDLE', t++); admit(t); continue; }
        const cur = q.shift();
        if (first[cur] === -1) first[cur] = t;
        const run = Math.min(quantum, rem[cur]);
        for (let k = 0; k < run; k++) { appendSlice(gantt, procs[cur].pid, t++); admit(t); }
        rem[cur] -= run;
        if (rem[cur] === 0) { fin[cur] = t; done++; } else q.push(cur);
      }
    } else if (policy === 'MLFQ') {
      const qs = [[], [], []], quanta = [2, 4, 8], enq = Array(n).fill(false);
      let sinceBoost = 0;
      const admit = (now) => { for (let i = 0; i < n; i++) if (!enq[i] && procs[i].arrival <= now) { qs[0].push(i); enq[i] = true; } };
      admit(0);
      while (done < n) {
        if (sinceBoost >= 14) {
          for (let lv = 1; lv < 3; lv++) while (qs[lv].length) qs[0].push(qs[lv].shift());
          sinceBoost = 0;
        }
        const lv = qs[0].length ? 0 : qs[1].length ? 1 : qs[2].length ? 2 : -1;
        if (lv === -1) { appendSlice(gantt, 'IDLE', t++); sinceBoost++; admit(t); continue; }
        const cur = qs[lv].shift();
        if (first[cur] === -1) first[cur] = t;
        let run = Math.min(quanta[lv], rem[cur]);
        let preempted = false;
        for (let k = 0; k < run; k++) {
          appendSlice(gantt, procs[cur].pid, t++); sinceBoost++; admit(t);
          if (lv > 0 && qs[0].length) {
            rem[cur] -= (k + 1);
            if (rem[cur] > 0) qs[lv].unshift(cur); else { fin[cur] = t; done++; }
            preempted = true; break;
          }
        }
        if (!preempted) {
          rem[cur] -= run;
          if (rem[cur] === 0) { fin[cur] = t; done++; } else qs[Math.min(2, lv + 1)].push(cur);
        }
      }
    } else { // Linux CFS
      const vr = Array(n).fill(0), wt = procs.map((p) => 1024 / Math.pow(1.25, p.nice)), joined = Array(n).fill(false);
      while (done < n) {
        let minV = Infinity;
        for (let i = 0; i < n; i++) if (joined[i] && rem[i] > 0) minV = Math.min(minV, vr[i]);
        if (!Number.isFinite(minV)) minV = 0;
        for (let i = 0; i < n; i++) if (!joined[i] && procs[i].arrival <= t) { joined[i] = true; vr[i] = minV; }
        let best = -1;
        for (let i = 0; i < n; i++) if (joined[i] && rem[i] > 0 && (best === -1 || vr[i] < vr[best])) best = i;
        if (best === -1) { appendSlice(gantt, 'IDLE', t++); continue; }
        if (first[best] === -1) first[best] = t;
        appendSlice(gantt, procs[best].pid, t++);
        vr[best] += 1024 / wt[best];
        if (--rem[best] === 0) { fin[best] = t; done++; }
      }
    }

    let sWait = 0, sTat = 0, sResp = 0, busy = 0, ctxSw = 0, prev = '';
    const maxT = Math.max(1, ...fin);
    for (let i = 0; i < n; i++) {
      const tat = fin[i] - procs[i].arrival;
      sTat += tat; sWait += tat - procs[i].burst; sResp += first[i] - procs[i].arrival;
    }
    gantt.forEach((s) => {
      if (s.pid !== 'IDLE') { busy += s.end - s.start; if (prev && prev !== s.pid) ctxSw++; prev = s.pid; }
    });
    return {
      policy, gantt, maxT, ctxSw,
      avgWait: sWait / n, avgTat: sTat / n, avgResp: sResp / n,
      util: (100 * busy) / maxT,
    };
  }

  function renderCPUTable() {
    const tbl = $('cpuTable');
    tbl.innerHTML = '<thead><tr><th>PID</th><th>Arr</th><th>Burst</th><th>Nice</th><th></th></tr></thead><tbody>' +
      cpuProcs.map((p, idx) => `<tr>
        <td><strong style="color:${COLORS[idx % COLORS.length]}">${p.pid}</strong></td>
        <td><input type="number" min="0" max="20" value="${p.arrival}" data-k="arrival" data-i="${idx}" style="width:52px" /></td>
        <td><input type="number" min="1" max="20" value="${p.burst}" data-k="burst" data-i="${idx}" style="width:52px" /></td>
        <td><input type="number" min="-10" max="10" value="${p.nice}" data-k="nice" data-i="${idx}" style="width:54px" /></td>
        <td><button class="btn coral" data-del="${idx}" style="padding:3px 7px;">×</button></td>
      </tr>`).join('') + '</tbody>';

    tbl.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', (e) => {
      const i = Number(e.target.dataset.i), k = e.target.dataset.k;
      cpuProcs[i][k] = Number(e.target.value) || 0;
      if (k === 'burst') cpuProcs[i][k] = Math.max(1, cpuProcs[i][k]);
      cpuAnimTick = 999; renderCPU();
    }));
    tbl.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', (e) => {
      if (cpuProcs.length <= 2) return;
      cpuProcs.splice(Number(e.target.dataset.del), 1);
      renderCPUTable(); cpuAnimTick = 999; renderCPU();
    }));
  }

  function renderCPU() {
    const policy = $('cpuPolicy').value;
    const q = Number($('rrQuantum').value);
    $('rrVal').textContent = q;
    const res = simulateCPU(policy, cpuProcs, q);
    const maxShow = Math.min(res.maxT, cpuAnimTick);
    $('cpuTickPill').textContent = `t = ${maxShow} / ${res.maxT}`;

    // Metrics
    $('cpuMetrics').innerHTML = [
      { k: 'Avg Waiting', v: `${res.avgWait.toFixed(2)} ms` },
      { k: 'Avg Turnaround', v: `${res.avgTat.toFixed(2)} ms` },
      { k: 'Avg Response', v: `${res.avgResp.toFixed(2)} ms` },
      { k: 'CPU Utilization', v: `${res.util.toFixed(1)}%` },
      { k: 'Context Switches', v: String(res.ctxSw) },
    ].map((m) => `<div class="m-chip"><div class="m-k">${m.k}</div><div class="m-v">${m.v}</div></div>`).join('');

    // Gantt Canvas
    const { ctx, w, h } = prep($('cpuGanttCanvas'));
    ctx.fillStyle = '#040710'; ctx.fillRect(0, 0, w, h);
    const padL = 24, padR = 24, usableW = w - padL - padR;
    const barY = 58, barH = 74;
    const colorMap = {};
    cpuProcs.forEach((p, i) => { colorMap[p.pid] = COLORS[i % COLORS.length]; });

    // Grid ticks
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.fillStyle = '#94a3b8'; ctx.font = '500 10px "JetBrains Mono", monospace';
    const stepT = Math.max(1, Math.ceil(res.maxT / 14));
    for (let t = 0; t <= res.maxT; t += stepT) {
      const x = padL + (t / res.maxT) * usableW;
      ctx.beginPath(); ctx.moveTo(x, 34); ctx.lineTo(x, barY + barH + 18); ctx.stroke();
      ctx.fillText(String(t), x - 4, barY + barH + 34);
    }

    res.gantt.forEach((s) => {
      if (s.start >= maxShow) return;
      const clippedEnd = Math.min(s.end, maxShow);
      const x1 = padL + (s.start / res.maxT) * usableW;
      const x2 = padL + (clippedEnd / res.maxT) * usableW;
      const bw = Math.max(2, x2 - x1 - 2);
      ctx.fillStyle = s.pid === 'IDLE' ? '#1e293b' : (colorMap[s.pid] || '#38bdf8');
      ctx.beginPath();
      ctx.roundRect(x1 + 1, barY, bw, barH, 6);
      ctx.fill();
      if (bw > 22) {
        ctx.fillStyle = s.pid === 'IDLE' ? '#94a3b8' : '#050811';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillText(s.pid, x1 + bw / 2 - 9, barY + barH / 2 + 4);
      }
    });

    // Playhead
    const px = padL + (maxShow / res.maxT) * usableW;
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, 28); ctx.lineTo(px, barY + barH + 16); ctx.stroke();
    ctx.fillStyle = '#e2e8f0'; ctx.font = '600 11.5px "JetBrains Mono", monospace';
    ctx.fillText(`Active Policy: ${policy} · Makespan ${res.maxT} ticks`, padL, 22);

    // Legend
    let lx = padL;
    cpuProcs.forEach((p, i) => {
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.fillRect(lx, h - 24, 10, 10);
      ctx.fillStyle = '#cbd5e1'; ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText(`${p.pid}(n=${p.nice})`, lx + 14, h - 15);
      lx += 82;
    });

    // All-6 Policy Race Comparison
    const policies = ['FCFS', 'SJF', 'SRTF', 'RR', 'MLFQ', 'CFS'];
    const race = policies.map((pol) => simulateCPU(pol, cpuProcs, q));
    const best = race.reduce((a, b) => (a.avgWait <= b.avgWait ? a : b));
    $('cpuBestPill').textContent = `Lowest Wait: ${best.policy} (${best.avgWait.toFixed(2)} ms)`;

    const rc = prep($('cpuRaceCanvas'));
    rc.ctx.fillStyle = '#040710'; rc.ctx.fillRect(0, 0, rc.w, rc.h);
    const maxVal = Math.max(1, ...race.map((r) => Math.max(r.avgWait, r.avgResp)));
    const slotW = (rc.w - 40) / policies.length;
    race.forEach((r, i) => {
      const gx = 24 + i * slotW;
      const bw = Math.min(28, (slotW - 18) / 2);
      const hW = Math.max(4, (r.avgWait / maxVal) * (rc.h - 58));
      const hR = Math.max(4, (r.avgResp / maxVal) * (rc.h - 58));
      rc.ctx.fillStyle = r.policy === policy ? '#38bdf8' : 'rgba(56,189,248,0.55)';
      rc.ctx.fillRect(gx, rc.h - 28 - hW, bw, hW);
      rc.ctx.fillStyle = r.policy === policy ? '#a78bfa' : 'rgba(167,139,250,0.55)';
      rc.ctx.fillRect(gx + bw + 4, rc.h - 28 - hR, bw, hR);
      rc.ctx.fillStyle = '#cbd5e1'; rc.ctx.font = '600 10.5px "JetBrains Mono", monospace';
      rc.ctx.fillText(r.policy, gx + 4, rc.h - 10);
      rc.ctx.fillStyle = '#94a3b8'; rc.ctx.font = '500 9.5px "JetBrains Mono", monospace';
      rc.ctx.fillText(r.avgWait.toFixed(1), gx, rc.h - 32 - hW);
    });
    rc.ctx.fillStyle = '#38bdf8'; rc.ctx.fillRect(rc.w - 210, 10, 10, 10);
    rc.ctx.fillStyle = '#cbd5e1'; rc.ctx.font = '500 10.5px "JetBrains Mono", monospace';
    rc.ctx.fillText('Avg Wait', rc.w - 196, 19);
    rc.ctx.fillStyle = '#a78bfa'; rc.ctx.fillRect(rc.w - 115, 10, 10, 10);
    rc.ctx.fillStyle = '#cbd5e1'; rc.ctx.fillText('Avg Resp', rc.w - 101, 19);
  }

  // =========================================================================
  // TAB 2: VIRTUAL MEMORY, TLB & BELADY'S ANOMALY LAB
  // =========================================================================
  let vmStepIdx = 0;

  function parseTrace() {
    const nums = $('vmTrace').value.split(/[\s,]+/).map((s) => parseInt(s, 10)).filter((n) => Number.isFinite(n) && n >= 0);
    return nums.length ? nums : [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5];
  }

  function simulateVM(policy, trace, nFrames, upTo = trace.length) {
    const frames = Array(nFrames).fill(-1);
    const loadAt = Array(nFrames).fill(-1);
    const lastUsed = Array(nFrames).fill(-1);
    const refBit = Array(nFrames).fill(0);
    const freq = Array(nFrames).fill(0);
    let clockHand = 0, faults = 0, tlbHits = 0;
    const tlb = []; // [{vpn, pfn}] MRU at index 0, max 4
    const history = [];

    const limit = Math.min(trace.length, upTo);
    for (let s = 0; s < limit; s++) {
      const vpn = trace[s];
      let tlbHit = false;
      const ti = tlb.findIndex((e) => e.vpn === vpn);
      if (ti !== -1) { tlbHit = true; tlbHits++; const e = tlb.splice(ti, 1)[0]; tlb.unshift(e); }

      let hitF = frames.indexOf(vpn);
      let isFault = false, evicted = -1;
      if (hitF !== -1) {
        lastUsed[hitF] = s; refBit[hitF] = 1; freq[hitF]++;
        if (!tlbHit) { tlb.unshift({ vpn, pfn: hitF }); if (tlb.length > 4) tlb.pop(); }
      } else {
        isFault = true; faults++;
        let v = frames.indexOf(-1);
        if (v === -1) {
          if (policy === 'FIFO') v = loadAt.indexOf(Math.min(...loadAt));
          else if (policy === 'LRU') v = lastUsed.indexOf(Math.min(...lastUsed));
          else if (policy === 'LFU') {
            v = 0;
            for (let f = 1; f < nFrames; f++) {
              if (freq[f] < freq[v] || (freq[f] === freq[v] && lastUsed[f] < lastUsed[v])) v = f;
            }
          } else if (policy === 'Clock') {
            while (true) {
              if (refBit[clockHand] === 0) { v = clockHand; clockHand = (clockHand + 1) % nFrames; break; }
              refBit[clockHand] = 0; clockHand = (clockHand + 1) % nFrames;
            }
          } else {
            let far = -1; v = 0;
            for (let f = 0; f < nFrames; f++) {
              const nxt = trace.indexOf(frames[f], s + 1);
              const dist = nxt === -1 ? 1e9 : nxt;
              if (dist > far) { far = dist; v = f; }
            }
          }
          evicted = frames[v];
          const eti = tlb.findIndex((e) => e.vpn === evicted);
          if (eti !== -1) tlb.splice(eti, 1);
        }
        frames[v] = vpn; loadAt[v] = s; lastUsed[v] = s; refBit[v] = 1; freq[v] = 1; hitF = v;
        tlb.unshift({ vpn, pfn: v }); if (tlb.length > 4) tlb.pop();
      }
      history.push({ step: s + 1, vpn, pfn: hitF, tlbHit, isFault, evicted, frames: [...frames], tlb: tlb.map((e) => ({ ...e })) });
    }
    return { faults, tlbHits, limit, frames, tlb, history };
  }

  function renderVM() {
    const policy = $('vmPolicy').value;
    const nFrames = Number($('vmFrames').value);
    $('vmFramesVal').textContent = nFrames;
    const trace = parseTrace();
    vmStepIdx = Math.max(1, Math.min(trace.length, vmStepIdx || trace.length));
    const res = simulateVM(policy, trace, nFrames, vmStepIdx);
    const cur = res.history[res.history.length - 1];

    $('vmStepPill').textContent = `Step ${vmStepIdx} / ${trace.length}`;
    const sp = $('vmStatusPill');
    sp.textContent = cur.tlbHit ? `TLB HIT: VPN ${cur.vpn} → PFN ${cur.pfn}` : cur.isFault ? `PAGE FAULT: Loaded VPN ${cur.vpn} → PFN ${cur.pfn}` : `PAGE TABLE HIT: VPN ${cur.vpn} → PFN ${cur.pfn}`;
    sp.className = 'pill ' + (cur.tlbHit ? 'emerald' : cur.isFault ? 'coral' : 'cyan');

    $('vmMetrics').innerHTML = [
      { k: 'Page Faults', v: String(res.faults) },
      { k: 'Page Hit Rate', v: `${((1 - res.faults / res.limit) * 100).toFixed(1)}%` },
      { k: 'TLB Hits', v: `${res.tlbHits} (${((res.tlbHits / res.limit) * 100).toFixed(0)}%)` },
      { k: 'Active VPN', v: `0x${cur.vpn.toString(16).toUpperCase().padStart(2, '0')}` },
      { k: 'Mapped PFN', v: `Frame ${cur.pfn}` },
    ].map((m) => `<div class="m-chip"><div class="m-k">${m.k}</div><div class="m-v">${m.v}</div></div>`).join('');

    // Draw Hardware MMU Pipeline Canvas
    const { ctx, w, h } = prep($('vmCanvas'));
    ctx.fillStyle = '#040710'; ctx.fillRect(0, 0, w, h);

    const drawBox = (x, y, bw, bh, title, accent) => {
      ctx.fillStyle = '#0d1526'; ctx.strokeStyle = accent; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = accent; ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.fillText(title, x + 10, y + 18);
    };

    const colW = (w - 64) / 3;
    // Box 1: Virtual Address Split
    drawBox(16, 20, colW, 110, '1. VIRTUAL ADDRESS (VA)', '#38bdf8');
    ctx.fillStyle = '#f1f5f9'; ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText(`VPN = ${cur.vpn}`, 28, 58);
    ctx.fillStyle = '#94a3b8'; ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText(`Offset = 0x3A4 (4KB page)`, 28, 80);
    ctx.fillStyle = cur.tlbHit ? '#34d399' : cur.isFault ? '#fb7185' : '#38bdf8';
    ctx.fillText(cur.tlbHit ? '⚡ Fast Path: TLB Hit (1 ns)' : cur.isFault ? '💾 Slow Path: Disk Swap (5 ms)' : '🔎 PT Walk (80 ns)', 28, 108);

    // Box 2: 4-Entry LRU TLB
    drawBox(32 + colW, 20, colW, 118, '2. 4-ENTRY LRU TLB', cur.tlbHit ? '#34d399' : '#a78bfa');
    cur.tlb.forEach((e, idx) => {
      ctx.fillStyle = e.vpn === cur.vpn ? '#34d399' : '#cbd5e1';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(`[${idx}] VPN ${e.vpn} → PFN ${e.pfn}`, 44 + colW, 56 + idx * 19);
    });

    // Box 3: Physical RAM Frames
    drawBox(48 + colW * 2, 20, colW, 118, `3. PHYSICAL RAM (${nFrames} FRAMES)`, cur.isFault ? '#fb7185' : '#fbbf24');
    cur.frames.forEach((vpn, f) => {
      const y = 54 + f * Math.min(15, 76 / nFrames);
      ctx.fillStyle = f === cur.pfn ? (cur.isFault ? '#fb7185' : '#34d399') : '#cbd5e1';
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.fillText(`PFN ${f}: ${vpn === -1 ? '[free]' : 'VPN ' + vpn}${f === cur.pfn ? ' ◀' : ''}`, 60 + colW * 2, y);
    });

    // Trace Timeline Strip at bottom
    const stripY = 154, cellW = Math.max(28, (w - 36) / trace.length);
    ctx.fillStyle = '#94a3b8'; ctx.font = '600 10.5px "JetBrains Mono", monospace';
    ctx.fillText('PAGE REFERENCE HISTORY (Green = Hit · Coral = Page Fault)', 18, stripY - 6);
    res.history.forEach((hr, i) => {
      const x = 18 + i * Math.min(cellW, (w - 36) / trace.length);
      const cw = Math.min(cellW - 4, (w - 36) / trace.length - 3);
      ctx.fillStyle = hr.isFault ? 'rgba(251,113,133,0.25)' : 'rgba(52,211,153,0.22)';
      ctx.strokeStyle = hr.isFault ? '#fb7185' : '#34d399';
      ctx.lineWidth = i === res.history.length - 1 ? 2.2 : 1;
      ctx.beginPath(); ctx.roundRect(x, stripY + 4, cw, h - stripY - 18, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f1f5f9'; ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillText(String(hr.vpn), x + cw / 2 - 4, stripY + 21);
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      hr.frames.forEach((fv, fi) => {
        ctx.fillStyle = fv === hr.vpn ? '#fbbf24' : '#94a3b8';
        ctx.fillText(fv === -1 ? '·' : String(fv), x + cw / 2 - 3, stripY + 40 + fi * Math.min(18, (h - stripY - 62) / nFrames));
      });
    });

    // Compare Table across all 5 policies
    const pols = ['FIFO', 'LRU', 'Clock', 'LFU', 'Optimal'];
    const rows = pols.map((p) => {
      const r3 = simulateVM(p, trace, 3, trace.length);
      const r4 = simulateVM(p, trace, 4, trace.length);
      const rCur = simulateVM(p, trace, nFrames, trace.length);
      const anomaly = r4.faults > r3.faults ? '🔥 BELADY!' : '—';
      return `<tr class="${p === policy ? 'hl' : ''}"><td><strong>${p}</strong></td><td>${rCur.faults}</td><td>${((1 - rCur.faults / trace.length) * 100).toFixed(1)}%</td><td>${r3.faults} → ${r4.faults}</td><td style="color:${r4.faults > r3.faults ? '#fb7185' : '#94a3b8'}">${anomaly}</td></tr>`;
    }).join('');
    $('vmCompareTable').innerHTML = `<thead><tr><th>Policy</th><th>Faults (${nFrames}f)</th><th>Hit %</th><th>3f → 4f</th><th>Belady?</th></tr></thead><tbody>${rows}</tbody>`;

    $('vmLog').innerHTML = res.history.slice(-7).reverse().map((hr) =>
      `<div class="${hr.isFault ? 'err' : hr.tlbHit ? 'ok' : 'info'}">#${hr.step}: VPN ${hr.vpn} → ${hr.isFault ? `FAULT (loaded PFN ${hr.pfn}${hr.evicted !== -1 ? `, evicted VPN ${hr.evicted}` : ''})` : hr.tlbHit ? `TLB HIT (PFN ${hr.pfn})` : `PT HIT (PFN ${hr.pfn})`}</div>`
    ).join('');
  }

  // =========================================================================
  // TAB 3: BINARY BUDDY & FREE-LIST HEAP ALLOCATOR
  // =========================================================================
  const HEAP_KB = 256;
  let allocBlocks = []; // [{id, start, size, req, free, color}]
  let nextAllocId = 1;

  function resetHeap() {
    allocBlocks = [{ id: 0, start: 0, size: HEAP_KB, req: 0, free: true, color: '' }];
    nextAllocId = 1;
    renderHeap();
  }

  function coalesceLinear() {
    allocBlocks.sort((a, b) => a.start - b.start);
    const out = [];
    for (const b of allocBlocks) {
      if (out.length && out[out.length - 1].free && b.free) out[out.length - 1].size += b.size;
      else out.push({ ...b });
    }
    allocBlocks = out;
  }

  function coalesceBuddy() {
    let merged = true;
    while (merged) {
      merged = false;
      allocBlocks.sort((a, b) => a.start - b.start);
      for (let i = 0; i < allocBlocks.length - 1; i++) {
        const a = allocBlocks[i], b = allocBlocks[i + 1];
        if (a.free && b.free && a.size === b.size && (a.start ^ a.size) === b.start) {
          allocBlocks.splice(i, 2, { id: 0, start: a.start, size: a.size * 2, req: 0, free: true, color: '' });
          merged = true; break;
        }
      }
    }
  }

  function allocateKB(req) {
    const strat = $('allocStrategy').value;
    if (strat === 'buddy') {
      let sz = 8;
      while (sz < req) sz <<= 1;
      let idx = -1, bestSz = Infinity;
      allocBlocks.forEach((b, i) => { if (b.free && b.size >= sz && b.size < bestSz) { bestSz = b.size; idx = i; } });
      if (idx === -1) return;
      while (allocBlocks[idx].size > sz) {
        const half = allocBlocks[idx].size / 2;
        const st = allocBlocks[idx].start;
        allocBlocks.splice(idx, 1,
          { id: 0, start: st, size: half, req: 0, free: true, color: '' },
          { id: 0, start: st + half, size: half, req: 0, free: true, color: '' }
        );
      }
      allocBlocks[idx] = { id: nextAllocId, start: allocBlocks[idx].start, size: sz, req, free: false, color: COLORS[(nextAllocId - 1) % COLORS.length] };
      nextAllocId++;
    } else {
      const cands = allocBlocks.map((b, i) => ({ b, i })).filter((x) => x.b.free && x.b.size >= req);
      if (!cands.length) return;
      let chosen = cands[0];
      if (strat === 'best') chosen = cands.reduce((a, b) => (a.b.size <= b.b.size ? a : b));
      if (strat === 'worst') chosen = cands.reduce((a, b) => (a.b.size >= b.b.size ? a : b));
      const { b, i } = chosen;
      const alloc = { id: nextAllocId, start: b.start, size: req, req, free: false, color: COLORS[(nextAllocId - 1) % COLORS.length] };
      const rem = b.size - req;
      if (rem > 0) allocBlocks.splice(i, 1, alloc, { id: 0, start: b.start + req, size: rem, req: 0, free: true, color: '' });
      else allocBlocks.splice(i, 1, alloc);
      nextAllocId++;
    }
    renderHeap();
  }

  function renderHeap() {
    const { ctx, w, h } = prep($('allocCanvas'));
    ctx.fillStyle = '#040710'; ctx.fillRect(0, 0, w, h);
    const pad = 22, barW = w - pad * 2, barY = 58, barH = 112;

    allocBlocks.forEach((b) => {
      const x = pad + (b.start / HEAP_KB) * barW;
      const bw = Math.max(2, (b.size / HEAP_KB) * barW - 2);
      ctx.fillStyle = b.free ? '#111c33' : b.color;
      ctx.strokeStyle = b.free ? 'rgba(148,163,184,0.35)' : '#050811';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.roundRect(x, barY, bw, barH, 6); ctx.fill(); ctx.stroke();

      // Show internal fragmentation stripe (buddy rounding waste)
      if (!b.free && b.size > b.req) {
        const usedW = (b.req / b.size) * bw;
        ctx.fillStyle = 'rgba(5,8,16,0.45)';
        ctx.fillRect(x + usedW, barY + 2, bw - usedW - 2, barH - 4);
      }

      if (bw > 30) {
        ctx.fillStyle = b.free ? '#94a3b8' : '#050811';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillText(b.free ? `FREE` : `#${b.id}`, x + 6, barY + 24);
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillText(`${b.size}K`, x + 6, barY + 42);
        if (!b.free && b.size > b.req) ctx.fillText(`(${b.req}K)`, x + 6, barY + 58);
      }
    });

    // Ruler
    ctx.fillStyle = '#94a3b8'; ctx.font = '500 10px "JetBrains Mono", monospace';
    for (let kb = 0; kb <= HEAP_KB; kb += 32) {
      const x = pad + (kb / HEAP_KB) * barW;
      ctx.fillText(`${kb}KB`, x - 10, barY + barH + 22);
    }
    ctx.fillStyle = '#e2e8f0'; ctx.font = '600 11.5px "JetBrains Mono", monospace';
    ctx.fillText(`Strategy: ${$('allocStrategy').selectedOptions[0].text} · Click any colored block to free()`, pad, 30);

    const used = allocBlocks.filter((b) => !b.free).reduce((a, b) => a + b.size, 0);
    const reqSum = allocBlocks.filter((b) => !b.free).reduce((a, b) => a + b.req, 0);
    const freeBlocks = allocBlocks.filter((b) => b.free);
    const totalFree = HEAP_KB - used;
    const maxFree = Math.max(0, ...freeBlocks.map((b) => b.size));
    const extFrag = totalFree > 0 ? ((1 - maxFree / totalFree) * 100) : 0;
    const intFrag = used - reqSum;

    $('allocFragPill').textContent = `External Frag: ${extFrag.toFixed(0)}% · Internal Waste: ${intFrag} KB`;
    $('allocMetrics').innerHTML = [
      { k: 'Allocated', v: `${used} / 256 KB` },
      { k: 'Free Memory', v: `${totalFree} KB` },
      { k: 'Largest Free Hole', v: `${maxFree} KB` },
      { k: 'External Frag', v: `${extFrag.toFixed(1)}%` },
      { k: 'Internal Waste', v: `${intFrag} KB` },
      { k: 'Free Segments', v: String(freeBlocks.length) },
    ].map((m) => `<div class="m-chip"><div class="m-k">${m.k}</div><div class="m-v">${m.v}</div></div>`).join('');
  }

  $('allocCanvas').addEventListener('click', (e) => {
    const rect = e.target.getBoundingClientRect();
    const rx = e.clientX - rect.left;
    const pad = 22, barW = rect.width - pad * 2;
    const kb = ((rx - pad) / barW) * HEAP_KB;
    const target = allocBlocks.find((b) => !b.free && kb >= b.start && kb <= b.start + b.size);
    if (!target) return;
    target.free = true; target.id = 0; target.req = 0;
    if ($('allocStrategy').value === 'buddy') coalesceBuddy(); else coalesceLinear();
    renderHeap();
  });

  // =========================================================================
  // TAB 4: CONCURRENCY ARENA (DINING PHILOSOPHERS + PRODUCER-CONSUMER)
  // =========================================================================
  let philMode = 'safe'; // 'safe' | 'deadlock'
  let syncPaused = false;
  let phils = [], forks = [], totalMeals = 0;
  let pcBuf = Array(8).fill(null), pcHead = 0, pcTail = 0, pcCount = 0, pcItemId = 1, pcProduced = 0, pcConsumed = 0;
  let syncAccum = 0;

  function resetSync() {
    phils = Array.from({ length: 5 }, (_, i) => ({ id: i, state: 'THINK', timer: 12 + i * 5, held: [] }));
    forks = Array(5).fill(-1);
    totalMeals = 0;
    pcBuf = Array(8).fill(null); pcHead = 0; pcTail = 0; pcCount = 0; pcItemId = 1; pcProduced = 0; pcConsumed = 0;
  }

  function stepConcurrency() {
    if (syncPaused) return;
    // Step Dining Philosophers
    let waitingCount = 0;
    for (const p of phils) {
      const left = p.id, right = (p.id + 1) % 5;
      const first = philMode === 'safe' ? Math.min(left, right) : left;
      const second = philMode === 'safe' ? Math.max(left, right) : right;

      if (p.state === 'THINK') {
        if (--p.timer <= 0) p.state = 'HUNGRY';
      } else if (p.state === 'HUNGRY') {
        if (forks[first] === -1) {
          forks[first] = p.id; p.held = [first]; p.state = 'HOLD_1';
        }
      } else if (p.state === 'HOLD_1') {
        if (forks[second] === -1) {
          forks[second] = p.id; p.held.push(second); p.state = 'EAT'; p.timer = 26;
        } else {
          waitingCount++;
        }
      } else if (p.state === 'EAT') {
        if (--p.timer <= 0) {
          p.held.forEach((f) => { forks[f] = -1; });
          p.held = []; p.state = 'THINK'; p.timer = 18 + (p.id * 7) % 15; totalMeals++;
        }
      }
    }
    const deadlocked = waitingCount === 5;
    const sp = $('philStatusPill');
    sp.textContent = deadlocked ? '☠️ DEADLOCK! ALL 5 HOLD 1 FORK' : (philMode === 'safe' ? 'DIJKSTRA HIERARCHY · LIVE' : 'NAIVE LEFT-FIRST · WATCHING...');
    sp.className = 'pill ' + (deadlocked ? 'coral' : 'emerald');
    $('philMealsPill').textContent = `Meals: ${totalMeals}`;

    // Step Producer-Consumer
    syncAccum++;
    const pSpeed = Number($('prodSpeed').value), cSpeed = Number($('consSpeed').value);
    if (syncAccum % Math.max(2, 13 - pSpeed) === 0 && pcCount < 8) {
      pcBuf[pcTail] = pcItemId++;
      pcTail = (pcTail + 1) % 8; pcCount++; pcProduced++;
    }
    if (syncAccum % Math.max(2, 13 - cSpeed) === 0 && pcCount > 0) {
      pcBuf[pcHead] = null;
      pcHead = (pcHead + 1) % 8; pcCount--; pcConsumed++;
    }
    $('pcSemPill').textContent = `empty=${8 - pcCount} · full=${pcCount} · done=${pcConsumed}`;
  }

  function drawConcurrency() {
    if (activeTab !== 'sync') return;
    // 1. Dining Philosophers Canvas
    const p1 = prep($('philCanvas'));
    const ctx = p1.ctx, cx = p1.w / 2, cy = p1.h / 2, R = Math.min(p1.w, p1.h) * 0.34;
    ctx.fillStyle = '#040710'; ctx.fillRect(0, 0, p1.w, p1.h);

    // Table
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a'; ctx.strokeStyle = 'rgba(148,163,184,0.28)'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();

    // Forks
    for (let f = 0; f < 5; f++) {
      const ang = ((f + 0.5) / 5) * Math.PI * 2 - Math.PI / 2;
      const fx = cx + Math.cos(ang) * R * 0.72, fy = cy + Math.sin(ang) * R * 0.72;
      ctx.beginPath(); ctx.arc(fx, fy, 11, 0, Math.PI * 2);
      ctx.fillStyle = forks[f] === -1 ? '#1e293b' : '#fbbf24'; ctx.fill();
      ctx.fillStyle = forks[f] === -1 ? '#94a3b8' : '#050811';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillText(`F${f}`, fx - 6, fy + 3.5);
    }

    // Philosophers
    const stateColors = { THINK: '#38bdf8', HUNGRY: '#fbbf24', HOLD_1: '#fb7185', EAT: '#34d399' };
    phils.forEach((p, i) => {
      const ang = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(ang) * R * 1.15, py = cy + Math.sin(ang) * R * 1.15;
      ctx.beginPath(); ctx.arc(px, py, 26, 0, Math.PI * 2);
      ctx.fillStyle = '#0b1121'; ctx.strokeStyle = stateColors[p.state]; ctx.lineWidth = 3; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f1f5f9'; ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillText(`P${i}`, px - 7, py - 2);
      ctx.fillStyle = stateColors[p.state]; ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillText(p.state, px - 17, py + 12);
    });

    // 2. Producer-Consumer Ring Buffer Canvas
    const p2 = prep($('pcCanvas'));
    const c2 = p2.ctx, rx = p2.w / 2, ry = p2.h / 2, rR = Math.min(p2.w, p2.h) * 0.30;
    c2.fillStyle = '#040710'; c2.fillRect(0, 0, p2.w, p2.h);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const sx = rx + Math.cos(ang) * rR, sy = ry + Math.sin(ang) * rR;
      const val = pcBuf[i];
      c2.beginPath(); c2.arc(sx, sy, 22, 0, Math.PI * 2);
      c2.fillStyle = val !== null ? 'rgba(56,189,248,0.22)' : '#0d1526';
      c2.strokeStyle = i === pcTail ? '#34d399' : i === pcHead ? '#fb7185' : 'rgba(148,163,184,0.3)';
      c2.lineWidth = (i === pcTail || i === pcHead) ? 2.6 : 1.3;
      c2.fill(); c2.stroke();
      c2.fillStyle = val !== null ? '#38bdf8' : '#475569';
      c2.font = '700 11px "JetBrains Mono", monospace';
      c2.fillText(val !== null ? `#${val}` : '—', sx - 9, sy + 4);
    }
    c2.fillStyle = '#e2e8f0'; c2.font = '700 13px "JetBrains Mono", monospace';
    c2.fillText(`Ring Buffer`, rx - 42, ry - 6);
    c2.fillStyle = '#34d399'; c2.font = '600 11px "JetBrains Mono", monospace';
    c2.fillText(`Prod: ${pcProduced}  Cons: ${pcConsumed}`, rx - 66, ry + 14);
  }

  // =========================================================================
  // TAB 5: DEADLOCK RAG & BANKER'S ALGORITHM STUDIO
  // =========================================================================
  let bankState = null;

  function setBankPreset(kind) {
    if (kind === 'safe') {
      bankState = {
        avail: [3, 3, 2],
        alloc: [[0, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]],
        max:   [[7, 5, 3], [3, 2, 2], [9, 0, 2], [2, 2, 2], [4, 3, 3]],
      };
    } else if (kind === 'unsafe') {
      bankState = {
        avail: [0, 0, 0],
        alloc: [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 0, 1]],
        max:   [[1, 1, 0], [0, 1, 1], [1, 0, 1], [1, 1, 1], [1, 0, 1]],
      };
    } else {
      bankState = {
        avail: [1, 1, 0],
        alloc: [[1, 0, 1], [1, 1, 0], [0, 1, 1], [2, 0, 0], [0, 0, 1]],
        max:   [[2, 1, 1], [2, 2, 0], [1, 2, 1], [3, 1, 1], [1, 1, 2]],
      };
    }
    renderBankers();
  }

  function renderBankers() {
    const { avail, alloc, max } = bankState;
    const n = alloc.length, m = avail.length;
    const need = alloc.map((row, i) => row.map((v, j) => max[i][j] - v));

    // Safety solver
    const work = [...avail], done = Array(n).fill(false), seq = [], trace = [];
    for (let step = 0; step < n; step++) {
      let pick = -1;
      for (let i = 0; i < n; i++) {
        if (!done[i] && need[i].every((nv, j) => nv <= work[j])) { pick = i; break; }
      }
      if (pick === -1) break;
      const before = [...work];
      for (let j = 0; j < m; j++) work[j] += alloc[pick][j];
      done[pick] = true; seq.push(pick);
      trace.push(`Step ${step + 1}: P${pick} Need [${need[pick]}] ≤ Work [${before}] → completes, Work becomes [${work}]`);
    }
    const safe = seq.length === n;
    $('bankAvailPill').textContent = `Avail: [${avail.join(', ')}]`;
    const vp = $('bankVerdictPill');
    vp.textContent = safe ? `SAFE: ${seq.map((i) => 'P' + i).join(' → ')}` : 'UNSAFE / DEADLOCK DETECTED!';
    vp.className = 'pill ' + (safe ? 'emerald' : 'coral');
    $('ragCyclePill').textContent = safe ? 'Cycles: 0 (Safe)' : 'Circular Wait Active!';
    $('ragCyclePill').className = 'pill ' + (safe ? 'emerald' : 'coral');

    $('bankTable').innerHTML = '<thead><tr><th>Proc</th><th>Alloc (A,B,C)</th><th>Max</th><th>Need</th><th>Status</th></tr></thead><tbody>' +
      alloc.map((row, i) => `<tr class="${done[i] ? '' : 'hl'}"><td><strong>P${i}</strong></td><td>[${row.join(', ')}]</td><td>[${max[i].join(', ')}]</td><td>[${need[i].join(', ')}]</td><td style="color:${done[i] ? '#34d399' : '#fb7185'}">${done[i] ? 'SAFE ✓' : 'BLOCKED ✕'}</td></tr>`).join('') + '</tbody>';

    $('bankLog').innerHTML = (safe
      ? trace.map((ln) => `<div class="ok">✓ ${ln}</div>`).join('')
      : (trace.map((ln) => `<div class="warn">• ${ln}</div>`).join('') + `<div class="err">✕ No remaining process satisfies Need ≤ Work [${work}]. Deadlock cycle among blocked processes!</div>`));

    // Draw Resource Allocation Graph Canvas
    const { ctx, w, h } = prep($('ragCanvas'));
    ctx.fillStyle = '#040710'; ctx.fillRect(0, 0, w, h);

    const pPos = Array.from({ length: n }, (_, i) => ({ x: 65 + (i * (w - 130)) / (n - 1), y: 74 }));
    const rPos = Array.from({ length: m }, (_, j) => ({ x: 110 + (j * (w - 220)) / (m - 1), y: h - 76 }));

    // Allocation edges (Resource -> Process, solid emerald) & Request edges (Process -> Resource, dashed coral/cyan)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < m; j++) {
        if (alloc[i][j] > 0) {
          ctx.strokeStyle = '#34d399'; ctx.lineWidth = 1.6; ctx.setLineDash([]);
          ctx.beginPath(); ctx.moveTo(rPos[j].x - 6, rPos[j].y - 24); ctx.lineTo(pPos[i].x - 6, pPos[i].y + 24); ctx.stroke();
        }
        if (need[i][j] > 0) {
          ctx.strokeStyle = done[i] ? 'rgba(56,189,248,0.45)' : '#fb7185';
          ctx.lineWidth = done[i] ? 1.2 : 2.3; ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.moveTo(pPos[i].x + 6, pPos[i].y + 24); ctx.lineTo(rPos[j].x + 6, rPos[j].y - 24); ctx.stroke();
        }
      }
    }
    ctx.setLineDash([]);

    // Process circles
    pPos.forEach((pt, i) => {
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 23, 0, Math.PI * 2);
      ctx.fillStyle = '#0d1526'; ctx.strokeStyle = done[i] ? '#38bdf8' : '#fb7185'; ctx.lineWidth = 2.6; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f1f5f9'; ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText(`P${i}`, pt.x - 8, pt.y + 4);
    });
    // Resource squares
    const rNames = ['R0 (A)', 'R1 (B)', 'R2 (C)'];
    rPos.forEach((pt, j) => {
      ctx.fillStyle = '#10192d'; ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.roundRect(pt.x - 36, pt.y - 22, 72, 44, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fbbf24'; ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillText(rNames[j], pt.x - 20, pt.y - 2);
      ctx.fillStyle = '#94a3b8'; ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText(`free=${avail[j]}`, pt.x - 20, pt.y + 14);
    });
  }

  // =========================================================================
  // TAB 6: UNIX INODE FILESYSTEM & WAL CRASH RECOVERY LAB
  // =========================================================================
  let fsDisk = Array(64).fill(null); // {name, color, isIndirect}
  let fsFiles = []; // [{ino, name, blocks, indirectBlk, color}]
  let fsWal = [];   // [{tx, name, blocks, committed, checkpointed, torn}]
  let fsNextTx = 1;

  function resetFS() {
    fsDisk = Array(64).fill(null); fsFiles = []; fsWal = []; fsNextTx = 1;
    writeFSFile('kernel.cfg', 2, false);
    writeFSFile('journal.db', 6, false);
  }

  function allocFreeBlocks(k) {
    const free = [];
    for (let i = 0; i < 64 && free.length < k; i++) if (!fsDisk[i]) free.push(i);
    return free.length === k ? free : null;
  }

  function writeFSFile(name, nBlocks, crashMidWrite = false) {
    const cleanName = (name || 'file.dat').trim();
    const totalNeeded = nBlocks > 4 ? nBlocks + 1 : nBlocks; // +1 indirect pointer block!
    const existingIdx = fsFiles.findIndex((f) => f.name === cleanName);
    if (existingIdx !== -1 && !crashMidWrite) deleteFSFile(cleanName);

    const blks = allocFreeBlocks(totalNeeded);
    if (!blks) { renderFS('Disk full — delete a file first!', 'err'); return; }
    const color = COLORS[fsNextTx % COLORS.length];
    const tx = {
      tx: fsNextTx++, name: cleanName, dataBlks: blks.slice(0, nBlocks),
      indirectBlk: nBlocks > 4 ? blks[nBlocks] : -1, color, committed: true, checkpointed: false, torn: false,
    };
    fsWal.push(tx);

    if (crashMidWrite) {
      // Also inject a torn uncommitted ghost transaction!
      fsWal.push({ tx: fsNextTx++, name: 'torn_ghost.tmp', dataBlks: [], indirectBlk: -1, color: '#fb7185', committed: false, checkpointed: false, torn: true });
      renderFS(`⚡ POWER LOSS after WAL Commit Tx#${tx.tx} ('${cleanName}') + Torn Uncommitted Tx#${tx.tx + 1}! Click "Replay WAL & fsck" to recover.`, 'warn');
      return;
    }

    checkpointTx(tx);
    renderFS(`Committed & checkpointed '${cleanName}' (${nBlocks} data blocks${tx.indirectBlk >= 0 ? ` + indirect blk #${tx.indirectBlk}` : ''}).`, 'ok');
  }

  function checkpointTx(tx) {
    if (tx.checkpointed || !tx.committed) return;
    tx.dataBlks.forEach((b) => { fsDisk[b] = { name: tx.name, color: tx.color, isIndirect: false }; });
    if (tx.indirectBlk >= 0) fsDisk[tx.indirectBlk] = { name: tx.name, color: tx.color, isIndirect: true };
    fsFiles = fsFiles.filter((f) => f.name !== tx.name);
    fsFiles.push({ ino: tx.tx, name: tx.name, blocks: tx.dataBlks, indirectBlk: tx.indirectBlk, color: tx.color });
    tx.checkpointed = true;
  }

  function deleteFSFile(name) {
    fsDisk = fsDisk.map((d) => (d && d.name === name ? null : d));
    fsFiles = fsFiles.filter((f) => f.name !== name);
    renderFS(`Unlinked '${name}' and freed its direct/indirect blocks.`, 'info');
  }

  function replayWAL() {
    let replayed = 0, discarded = 0;
    fsWal.forEach((tx) => {
      if (tx.committed && !tx.checkpointed) { checkpointTx(tx); replayed++; }
      else if (!tx.committed) { discarded++; }
    });
    fsWal = fsWal.filter((tx) => tx.committed);
    renderFS(`♻️ WAL Recovery complete: replayed ${replayed} committed tx, discarded ${discarded} torn tx. fsck = 100% CLEAN.`, 'ok');
  }

  function renderFS(msg = '', cls = 'info') {
    const used = fsDisk.filter(Boolean).length;
    const pendingCrash = fsWal.some((t) => !t.checkpointed || !t.committed);
    $('fsUsagePill').textContent = `${used} / 64 Blocks Used`;
    $('fsFilesPill').textContent = `${fsFiles.length} Files`;
    $('walCountPill').textContent = `${fsWal.length} WAL Tx`;
    const fp = $('fsckPill');
    fp.textContent = pendingCrash ? 'NEEDS WAL REPLAY' : 'fsck: CLEAN ✓';
    fp.className = 'pill ' + (pendingCrash ? 'coral' : 'emerald');

    $('fsGrid').innerHTML = fsDisk.map((cell, i) => {
      if (!cell) return `<div class="blk" title="Block #${i} (Free)">${i}</div>`;
      return `<div class="blk used ${cell.isIndirect ? 'indirect' : ''}" style="background:${cell.color}" title="Block #${i}: ${cell.name}${cell.isIndirect ? ' (Indirect Pointer Block)' : ''}">${cell.isIndirect ? 'PTR' : i}</div>`;
    }).join('');

    $('fsTable').innerHTML = '<thead><tr><th>Inode</th><th>Filename</th><th>Direct Blks</th><th>Indirect</th><th></th></tr></thead><tbody>' +
      fsFiles.map((f) => `<tr>
        <td>#${f.ino}</td>
        <td><strong style="color:${f.color}">${f.name}</strong></td>
        <td>[${f.blocks.slice(0, 4).join(',')}]</td>
        <td>${f.indirectBlk >= 0 ? `Blk ${f.indirectBlk} → [${f.blocks.slice(4).join(',')}]` : '—'}</td>
        <td><button class="btn coral" data-rm="${f.name}" style="padding:2px 7px;">rm</button></td>
      </tr>`).join('') + '</tbody>';
    $('fsTable').querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => deleteFSFile(b.dataset.rm)));

    const logLines = fsWal.slice().reverse().map((tx) =>
      `<div class="${!tx.committed ? 'err' : tx.checkpointed ? 'ok' : 'warn'}">Tx#${tx.tx} '${tx.name}' — ${!tx.committed ? 'TORN (UNCOMMITTED)' : tx.checkpointed ? 'COMMITTED + CHECKPOINTED' : 'COMMITTED IN WAL (UNCHECKPOINTED!)'}</div>`
    ).join('');
    $('fsLog').innerHTML = (msg ? `<div class="${cls}" style="margin-bottom:6px;font-weight:700;">${msg}</div>` : '') + logLines;
  }

  // =========================================================================
  // TAB 7: DISK ARM SEEK & RING-3 -> RING-0 SYSCALL VISUALIZER
  // =========================================================================
  const DISK_QUEUE = [98, 183, 37, 122, 14, 124, 65, 67];
  let diskProg = 1.0, diskAnim = null;
  let trapPhase = 0, trapType = 'syscall', trapTimer = null;

  function computeDiskPath(policy, head) {
    const reqs = [...DISK_QUEUE];
    let order = [];
    if (policy === 'FCFS') order = reqs;
    else if (policy === 'SSTF') {
      let cur = head; const rem = [...reqs];
      while (rem.length) {
        let bi = 0;
        for (let i = 1; i < rem.length; i++) if (Math.abs(rem[i] - cur) < Math.abs(rem[bi] - cur)) bi = i;
        cur = rem.splice(bi, 1)[0]; order.push(cur);
      }
    } else {
      const left = reqs.filter((r) => r < head).sort((a, b) => a - b);
      const right = reqs.filter((r) => r >= head).sort((a, b) => a - b);
      if (policy === 'SCAN') order = [...right, ...(left.length ? [199, ...left.reverse()] : [])];
      else if (policy === 'C-SCAN') order = [...right, ...(left.length ? [199, 0, ...left] : [])];
      else if (policy === 'LOOK') order = [...right, ...left.reverse()];
      else order = [...right, ...left];
    }
    const path = [head, ...order];
    let seek = 0;
    for (let i = 1; i < path.length; i++) seek += Math.abs(path[i] - path[i - 1]);
    return { policy, path, seek };
  }

  function renderDisk() {
    const policy = $('diskPolicy').value;
    const head = Math.max(0, Math.min(199, Number($('diskHead').value) || 53));
    const cur = computeDiskPath(policy, head);
    $('diskSeekPill').textContent = `Total Seek: ${cur.seek} cyl`;

    const all = ['FCFS', 'SSTF', 'SCAN', 'C-SCAN', 'LOOK', 'C-LOOK'].map((p) => computeDiskPath(p, head));
    $('diskMetrics').innerHTML = all.map((r) =>
      `<div class="m-chip" style="${r.policy === policy ? 'border-color:#38bdf8;' : ''}"><div class="m-k">${r.policy}</div><div class="m-v">${r.seek} cyl</div></div>`
    ).join('');

    const { ctx, w, h } = prep($('diskCanvas'));
    ctx.fillStyle = '#040710'; ctx.fillRect(0, 0, w, h);
    const padL = 28, padR = 24, padT = 36, padB = 22;
    const uw = w - padL - padR, uh = h - padT - padB;

    // Cylinder ruler
    ctx.strokeStyle = 'rgba(148,163,184,0.18)'; ctx.fillStyle = '#94a3b8'; ctx.font = '500 10px "JetBrains Mono", monospace';
    for (const c of [0, 50, 100, 150, 199]) {
      const x = padL + (c / 199) * uw;
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, h - padB); ctx.stroke();
      ctx.fillText(String(c), x - 8, 22);
    }

    const totalSegs = cur.path.length - 1;
    const exactSeg = diskProg * totalSegs;
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.4; ctx.beginPath();
    cur.path.forEach((cyl, i) => {
      if (i > Math.ceil(exactSeg)) return;
      let px = padL + (cyl / 199) * uw;
      let py = padT + (i / totalSegs) * uh;
      if (i > exactSeg) {
        const prevC = cur.path[i - 1], frac = exactSeg - (i - 1);
        px = padL + ((prevC + (cyl - prevC) * frac) / 199) * uw;
        py = padT + ((i - 1 + frac) / totalSegs) * uh;
      }
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();

    cur.path.forEach((cyl, i) => {
      if (i > Math.floor(exactSeg)) return;
      const px = padL + (cyl / 199) * uw, py = padT + (i / totalSegs) * uh;
      ctx.beginPath(); ctx.arc(px, py, i === 0 ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#34d399' : '#fbbf24'; ctx.fill();
      ctx.fillStyle = '#e2e8f0'; ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.fillText(String(cyl), cyl > 180 ? px - 26 : px + 9, py + 3.5);
    });
  }

  function renderTrap() {
    const { ctx, w, h } = prep($('trapCanvas'));
    ctx.fillStyle = '#040710'; ctx.fillRect(0, 0, w, h);
    const stages = trapType === 'syscall'
      ? [
          { ring: 'RING 3', label: 'User App calls read(fd, buf, 4096)', sub: 'RDI=fd, RSI=buf, RAX=SYS_read', color: '#38bdf8' },
          { ring: 'TRAP',   label: 'CPU executes syscall → MSR_LSTAR', sub: 'CPL 3→0, save RIP/RFLAGS, switch to kstack (~65 ns)', color: '#fbbf24' },
          { ring: 'RING 0', label: 'VFS → Page Cache / NVMe Driver', sub: 'Validate user pointer, copy_to_user()', color: '#fb7185' },
          { ring: 'SYSRET', label: 'Restore User Registers → Return to Ring 3', sub: 'RAX = bytes_read, CPL 0→3 (~45 ns)', color: '#34d399' },
        ]
      : [
          { ring: 'RING 3', label: 'Process P1 executing user instructions', sub: 'APIC Hardware Timer fires IRQ 0 (1 ms tick)', color: '#38bdf8' },
          { ring: 'IDT',    label: 'CPU saves Trapframe & jumps to IDT[32]', sub: 'Push SS, RSP, RFLAGS, CS, RIP onto kernel stack', color: '#fbbf24' },
          { ring: 'RING 0', label: 'Scheduler picks P2 → switch_to(P1, P2)', sub: 'Swap CR3 (Page Table Root) + flush/ASID TLB (~1.8 µs)', color: '#a78bfa' },
          { ring: 'IRETQ',  label: 'Resume Process P2 in Ring 3 User Mode', sub: 'P2 resumes seamlessly from its saved RIP', color: '#34d399' },
        ];

    const boxH = 54, gap = 16, startY = 20;
    stages.forEach((st, i) => {
      const y = startY + i * (boxH + gap);
      const active = i <= trapPhase;
      ctx.fillStyle = active ? 'rgba(16,25,45,0.95)' : '#090f1d';
      ctx.strokeStyle = active ? st.color : 'rgba(148,163,184,0.18)';
      ctx.lineWidth = i === trapPhase ? 2.6 : 1.3;
      ctx.beginPath(); ctx.roundRect(18, y, w - 36, boxH, 10); ctx.fill(); ctx.stroke();

      ctx.fillStyle = active ? st.color : '#475569';
      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.fillText(st.ring, 30, y + 22);
      ctx.fillStyle = active ? '#f1f5f9' : '#64748b';
      ctx.font = '700 12px "Inter", sans-serif';
      ctx.fillText(st.label, 96, y + 22);
      ctx.fillStyle = active ? '#94a3b8' : '#475569';
      ctx.font = '500 10.5px "JetBrains Mono", monospace';
      ctx.fillText(st.sub, 96, y + 41);

      if (i < stages.length - 1) {
        ctx.strokeStyle = i < trapPhase ? '#fbbf24' : 'rgba(148,163,184,0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(w / 2, y + boxH); ctx.lineTo(w / 2, y + boxH + gap); ctx.stroke();
      }
    });

    const cur = stages[Math.min(trapPhase, stages.length - 1)];
    $('trapStatePill').textContent = `${cur.ring} · STEP ${trapPhase + 1}/4`;
    $('trapLog').innerHTML = stages.slice(0, trapPhase + 1).map((s, idx) =>
      `<div class="${idx === trapPhase ? 'ok' : 'info'}">[${s.ring}] ${s.label} — ${s.sub}</div>`
    ).join('');
  }

  function triggerTrap(type) {
    trapType = type; trapPhase = 0; renderTrap();
    clearInterval(trapTimer);
    trapTimer = setInterval(() => {
      if (trapPhase < 3) { trapPhase++; renderTrap(); } else clearInterval(trapTimer);
    }, 650);
  }

  // =========================================================================
  // TAB 8: 24-QUESTION OS SYSTEMS INTERVIEW QUIZ ARENA
  // =========================================================================
  const QUIZ = [
    { t: 'CPU SCHEDULING', d: 'CORE', q: 'Which scheduling algorithm provably minimizes average waiting time for a known set of jobs?', opts: ['Round-Robin', 'SRTF (Preemptive Shortest Job First)', 'FCFS', 'Priority with Aging'], a: 1, exp: 'SRTF always runs the job with the shortest remaining burst, minimizing total completion and waiting time by an exchange argument.' },
    { t: 'LINUX CFS', d: 'SYSTEMS', q: 'In Linux CFS, how does giving a process a lower nice value (higher priority) affect its vruntime growth?', opts: ['vruntime grows faster', 'vruntime grows slower so it stays leftmost in the RB-tree longer', 'It bypasses the RB-tree completely', 'vruntime becomes negative'], a: 1, exp: 'vruntime += delta_exec × (1024 / weight). Higher priority = larger weight = slower vruntime growth = more real CPU time.' },
    { t: 'MLFQ', d: 'SYSTEMS', q: 'Why does a Multi-Level Feedback Queue (MLFQ) perform periodic priority boosts?', opts: ['To increase context switches', 'To prevent starvation of CPU-bound jobs and adapt when a job changes phase to I/O-bound', 'To clear the TLB', 'To enforce FIFO order'], a: 1, exp: 'Without periodic boosts, continuous interactive arrivals could starve long CPU-bound tasks stranded in the lowest queue.' },
    { t: 'VIRTUAL MEMORY', d: 'CORE', q: 'What causes Belady’s Anomaly in FIFO page replacement?', opts: ['TLB overflow', 'FIFO lacks the stack inclusion property (pages in k frames are not necessarily a subset of pages in k+1 frames)', 'Thrashing on SSDs', 'Page size mismatch'], a: 1, exp: 'LRU and Optimal satisfy the stack inclusion property and never suffer Belady’s Anomaly; FIFO does not (e.g., 1,2,3,4,1,2,5,1,2,3,4,5 faults 9 times at 3 frames vs 10 at 4 frames).' },
    { t: 'TLB & HARDWARE', d: 'SYSTEMS', q: 'What is the purpose of ASID / PCID tags inside modern CPU TLBs?', opts: ['Encrypt page frames', 'Avoid flushing the entire TLB on every process context switch', 'Increase page size to 2 MB', 'Replace the L1 cache'], a: 1, exp: 'Address Space Identifiers tag each TLB entry with its process ID so entries from multiple processes coexist safely across CR3 swaps.' },
    { t: 'PAGING', d: 'CORE', q: 'Why do 64-bit operating systems use 4- or 5-level hierarchical page tables instead of a flat linear page table?', opts: ['Flat tables are faster to walk', 'Most of the 48-bit virtual address space is sparse/unused, so multi-level tables skip allocating unmapped subtrees', 'Hardware prohibits flat arrays', 'To prevent page faults'], a: 1, exp: 'A flat 48-bit page table with 4 KB pages would consume 512 GB per process! Hierarchical radix trees allocate tables only for populated regions.' },
    { t: 'MEMORY ALLOCATION', d: 'SYSTEMS', q: 'In a Binary Buddy Allocator, how is the buddy address of a block at `addr` with size `2^k` computed in O(1)?', opts: ['addr + 4096', 'addr ^ (1 << k)', 'addr / 2', 'addr % (1 << k)'], a: 1, exp: 'Aligned power-of-2 buddies differ strictly in bit k, so bitwise XOR (`addr ^ size`) yields the exact buddy address in one CPU cycle.' },
    { t: 'MEMORY', d: 'CORE', q: 'What is Copy-on-Write (CoW) during Unix `fork()`?', opts: ['Duplicating all RAM pages eagerly before fork returns', 'Sharing physical pages read-only until either parent or child writes, triggering a page fault to copy only the modified page', 'Compressing memory to swap', 'Skipping page table creation'], a: 1, exp: 'CoW makes `fork()` + `exec()` lightning fast because unmodified parent memory is never physically copied.' },
    { t: 'CONCURRENCY', d: 'CORE', q: 'Why must a `condition_variable::wait()` always be wrapped in a `while (!predicate)` loop instead of an `if`?', opts: ['C++ syntax requires while', 'Spurious wakeups and another thread consuming the condition before the woken thread re-acquires the mutex', 'Mutexes unlock twice', 'To prevent compiler optimizations'], a: 1, exp: 'Mesa-semantics condition variables allow both OS spurious wakeups and race conditions where a rival thread steals the resource between signal and re-lock.' },
    { t: 'DEADLOCK', d: 'CORE', q: 'Which of Coffman’s 4 deadlock conditions is broken by Dijkstra’s Resource Hierarchy (locking forks in ascending ID order)?', opts: ['Mutual Exclusion', 'Hold and Wait', 'No Preemption', 'Circular Wait'], a: 3, exp: 'Enforcing a global total order on lock acquisition makes a wait-for cycle mathematically impossible.' },
    { t: 'DEADLOCK', d: 'SYSTEMS', q: 'In Banker’s Algorithm, what does an UNSAFE state guarantee?', opts: ['Deadlock has already happened right now', 'Deadlock MAY occur if processes request up to their remaining Max need; safety is no longer guaranteed', 'All processes will crash', 'CPU utilization drops to 0%'], a: 1, exp: 'Unsafe is a superset of deadlocked states: every deadlocked state is unsafe, but an unsafe state only means the OS cannot guarantee a safe completion sequence.' },
    { t: 'LOCKING', d: 'HARD', q: 'When is a Spinlock preferable over a blocking Mutex in kernel code?', opts: ['During 10 ms disk I/O', 'On a single-core non-preemptive CPU', 'When the critical section is tiny (< context switch cost) on a multi-core CPU, or inside an interrupt handler that cannot sleep', 'Always'], a: 2, exp: 'Blocking a thread costs microseconds of context switching, and interrupt handlers cannot sleep; spinning for ~20 ns beats sleeping on SMP hardware.' },
    { t: 'CONCURRENCY', d: 'HARD', q: 'What is Priority Inversion (famous from the Mars Pathfinder bug) and how do kernels fix it?', opts: ['Low-priority thread holds a lock needed by a high-priority thread while medium-priority threads preempt it; fixed via Priority Inheritance', 'High-priority threads starve low ones; fixed by FCFS', 'Mutexes reverse FIFO order', 'Interrupts run in Ring 3'], a: 0, exp: 'Priority Inheritance temporarily elevates the lock-holding low-priority thread to the priority of the highest blocked waiter until it releases the lock.' },
    { t: 'FILESYSTEMS', d: 'CORE', q: 'In a Unix filesystem, where is a file’s name stored?', opts: ['Inside the inode itself', 'Inside the parent directory’s data blocks as a (filename → inode#) entry', 'In the superblock', 'In the first data block of the file'], a: 1, exp: 'Separating directory entries from inodes enables hard links: multiple filenames can point to the exact same inode number and refcount.' },
    { t: 'STORAGE & WAL', d: 'SYSTEMS', q: 'What is the fundamental Write-Ahead Logging (WAL) rule that guarantees crash consistency?', opts: ['Write data blocks before the journal', 'Flush the journal transaction + commit record to durable storage BEFORE checkpointing modified metadata/data in place', 'Disable disk caches completely', 'Run fsck on every write'], a: 1, exp: 'Once the commit record is durable in the WAL, any subsequent power loss is recovered idempotently by replaying committed transactions.' },
    { t: 'STORAGE & WAL', d: 'HARD', q: 'How does Ordered Journaling (ext4 `data=ordered`) prevent exposing garbage bytes after a crash without double-writing all data?', opts: ['By writing data blocks to their final disk location BEFORE committing the metadata transaction to the journal', 'By skipping metadata journaling', 'By zeroing the whole disk on boot', 'By using RAID 0'], a: 0, exp: 'Writing data blocks before committing the metadata pointer ensures an inode never points to stale/uninitialized blocks after crash replay.' },
    { t: 'DISK I/O', d: 'CORE', q: 'Why does LOOK outperform SCAN (Elevator) in disk arm scheduling?', opts: ['LOOK ignores cylinder numbers', 'LOOK reverses direction at the farthest pending request instead of needlessly traveling all the way to cylinder 0 or max_cyl', 'LOOK uses random seeks', 'SCAN only serves writes'], a: 1, exp: 'Skipping empty boundary cylinders eliminates wasted head travel while keeping the same starvation-free sweep behavior.' },
    { t: 'KERNEL & TRAPS', d: 'SYSTEMS', q: 'Why cannot a Ring-3 user process jump directly to a kernel function address?', opts: ['Kernel addresses are unaligned', 'Hardware privilege protection (CPL 3 vs 0) blocks access; controlled entry must happen via `syscall`/trap gate into kernel-defined entrypoints', 'C compilers forbid it', 'Stack pointers are 32-bit'], a: 1, exp: 'The CPU enforces Ring 0/3 isolation in hardware and switches to the kernel stack via MSR_LSTAR/IDT so user code cannot hijack kernel execution.' },
    { t: 'POSIX SHELL', d: 'CORE', q: 'In `cmd1 | cmd2`, why must the parent shell close BOTH ends of the pipe after forking the children?', opts: ['To free RAM immediately', 'So `cmd2` receives EOF once `cmd1` exits (otherwise the open write-end in the parent keeps `cmd2` hanging forever!)', 'Because `pipe()` only allows 1 fd', 'To prevent SIGPIPE'], a: 1, exp: 'A pipe reader only sees EOF when ALL write file descriptors referencing the pipe are closed—including the parent’s copy!' },
    { t: 'PROCESSES', d: 'CORE', q: 'What is a Zombie process (`Z` state) in Unix/Linux?', opts: ['A process consuming 100% CPU', 'A terminated child whose exit status has not yet been reaped by its parent via `wait()`/`waitpid()`', 'An orphaned daemon adopted by PID 1', 'A swapped-out thread'], a: 1, exp: 'The kernel retains the child’s tiny task_struct/PID slot solely to hold its exit code until the parent calls `waitpid()`.' },
    { t: 'MEMORY', d: 'HARD', q: 'What is Thrashing and what is the primary OS remedy?', opts: ['Excessive CPU cache misses; fix by overclocking', 'System spends nearly all time paging because combined working sets exceed physical RAM; fix by reducing multiprogramming degree (suspending processes) or adding RAM', 'Disk fragmentation; fix by defrag', 'Deadlock in malloc'], a: 1, exp: 'When Σ WorkingSet > RAM, CPU utilization collapses while disk I/O saturates. Working-set admission control suspends jobs until RAM fits active working sets.' },
    { t: 'STORAGE', d: 'HARD', q: 'Why do SSDs require a Flash Translation Layer (FTL) and Garbage Collection?', opts: ['SSDs spin faster than HDDs', 'NAND flash writes in pages (4–16 KB) but can only erase in large blocks (MBs) and has limited P/E endurance, requiring out-of-place log writes + wear leveling', 'SATA cables require it', 'To emulate FAT32'], a: 1, exp: 'Because flash pages cannot be overwritten in place without erasing an entire erase-block, FTL remaps logical LBAs dynamically and runs wear leveling.' },
    { t: 'SYNC & ATOMICS', d: 'HARD', q: 'What is the ABA problem in lock-free Compare-And-Swap (CAS) data structures?', opts: ['Two threads acquire locks in opposite order', 'A value changes A → B → A between a thread’s read and CAS, tricking CAS into succeeding even though underlying memory was recycled/mutated', 'Cache line false sharing', 'Branch misprediction'], a: 1, exp: 'Solved via versioned tagged pointers (pointer + monotonic counter via double-width CAS) or hazard pointers / epoch-based reclamation.' },
    { t: 'LINUX KERNEL', d: 'SYSTEMS', q: 'Why does `io_uring` dramatically outperform classic `read()`/`write()` + `epoll()` at high IOPS?', opts: ['It runs inside the browser', 'Shared user/kernel lock-free Submission & Completion Ring buffers enable batched asynchronous I/O with near-zero syscalls per operation', 'It disables page tables', 'It stores files in L1 cache'], a: 1, exp: 'Shared ring buffers amortize or eliminate Ring 3↔Ring 0 transition overhead (and `SQPOLL` can submit I/O with zero syscalls).' },
  ];

  let qIdx = 0, qAnswered = Array(QUIZ.length).fill(-1), qStreak = 0;

  function renderQuiz() {
    const item = QUIZ[qIdx];
    const picked = qAnswered[qIdx];
    const doneCnt = qAnswered.filter((x) => x !== -1).length;
    const okCnt = qAnswered.filter((x, i) => x === QUIZ[i].a).length;

    $('quizProgPill').textContent = `Question ${qIdx + 1} / ${QUIZ.length}`;
    $('quizScorePill').textContent = `Score: ${okCnt} / ${doneCnt}`;
    $('quizStreakPill').textContent = `Streak: ${qStreak} 🔥`;
    $('quizTopicHd').textContent = `TOPIC: ${item.t}`;
    $('quizDiffPill').textContent = item.d;
    $('quizDiffPill').className = 'pill ' + (item.d === 'HARD' ? 'coral' : item.d === 'SYSTEMS' ? 'purple' : 'cyan');
    $('quizQ').textContent = item.q;

    const opts = $('quizOpts');
    opts.innerHTML = '';
    item.opts.forEach((txt, i) => {
      const btn = document.createElement('button');
      btn.className = 'quiz-opt';
      if (picked !== -1) {
        btn.disabled = true;
        if (i === item.a) btn.classList.add('correct');
        else if (i === picked) btn.classList.add('wrong');
      }
      btn.textContent = `${String.fromCharCode(65 + i)}. ${txt}`;
      btn.addEventListener('click', () => {
        if (qAnswered[qIdx] !== -1) return;
        qAnswered[qIdx] = i;
        qStreak = i === item.a ? qStreak + 1 : 0;
        renderQuiz();
      });
      opts.appendChild(btn);
    });

    const exp = $('quizExp');
    if (picked !== -1) {
      exp.style.display = 'block';
      exp.innerHTML = `<strong>${picked === item.a ? '✅ Correct!' : '❌ Not quite — Answer: ' + String.fromCharCode(65 + item.a)}</strong><br/>${item.exp}`;
    } else {
      exp.style.display = 'none';
    }
  }

  // =========================================================================
  // EVENT WIRING & ANIMATION LOOP
  // =========================================================================
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      activeTab = btn.dataset.tab;
      $('panel-' + activeTab).classList.add('active');
      redrawActiveTab();
    });
  });

  function redrawActiveTab() {
    if (activeTab === 'cpu') renderCPU();
    else if (activeTab === 'vm') renderVM();
    else if (activeTab === 'alloc') renderHeap();
    else if (activeTab === 'sync') drawConcurrency();
    else if (activeTab === 'deadlock') renderBankers();
    else if (activeTab === 'fs') renderFS();
    else if (activeTab === 'disk') { renderDisk(); renderTrap(); }
    else if (activeTab === 'quiz') renderQuiz();
  }

  // CPU Controls
  $('cpuPolicy').addEventListener('change', () => { cpuAnimTick = 999; renderCPU(); });
  $('rrQuantum').addEventListener('input', () => { cpuAnimTick = 999; renderCPU(); });
  $('cpuPlayBtn').addEventListener('click', () => {
    clearInterval(cpuAnimTimer);
    const maxT = simulateCPU($('cpuPolicy').value, cpuProcs, Number($('rrQuantum').value)).maxT;
    cpuAnimTick = 0; renderCPU();
    cpuAnimTimer = setInterval(() => {
      cpuAnimTick++;
      renderCPU();
      if (cpuAnimTick >= maxT) clearInterval(cpuAnimTimer);
    }, 95);
  });
  $('cpuRandBtn').addEventListener('click', () => {
    cpuProcs = Array.from({ length: 5 }, (_, i) => ({
      pid: `P${i + 1}`, arrival: i === 0 ? 0 : Math.floor(Math.random() * 8),
      burst: 2 + Math.floor(Math.random() * 9), priority: 1 + Math.floor(Math.random() * 3),
      nice: [-5, -2, 0, 2, 5][Math.floor(Math.random() * 5)],
    }));
    renderCPUTable(); cpuAnimTick = 999; renderCPU();
  });
  $('cpuResetBtn').addEventListener('click', () => { cpuProcs = defaultProcs(); renderCPUTable(); cpuAnimTick = 999; renderCPU(); });
  $('cpuAddBtn').addEventListener('click', () => {
    if (cpuProcs.length >= 8) return;
    cpuProcs.push({ pid: `P${cpuProcs.length + 1}`, arrival: cpuProcs.length, burst: 4, priority: 2, nice: 0 });
    renderCPUTable(); cpuAnimTick = 999; renderCPU();
  });

  // VM Controls
  $('vmPolicy').addEventListener('change', renderVM);
  $('vmFrames').addEventListener('input', renderVM);
  $('vmTrace').addEventListener('change', () => { vmStepIdx = parseTrace().length; renderVM(); });
  $('vmStepBtn').addEventListener('click', () => {
    const len = parseTrace().length;
    vmStepIdx = vmStepIdx >= len ? 1 : vmStepIdx + 1;
    renderVM();
  });
  $('vmRunAllBtn').addEventListener('click', () => { vmStepIdx = parseTrace().length; renderVM(); });
  $('vmBeladyBtn').addEventListener('click', () => {
    $('vmPolicy').value = 'FIFO';
    $('vmTrace').value = '1,2,3,4,1,2,5,1,2,3,4,5';
    $('vmFrames').value = $('vmFrames').value === '3' ? '4' : '3';
    vmStepIdx = 12;
    renderVM();
  });

  // Alloc Controls
  $('allocStrategy').addEventListener('change', resetHeap);
  document.querySelectorAll('[data-alloc]').forEach((b) => b.addEventListener('click', () => allocateKB(Number(b.dataset.alloc))));
  $('allocStressBtn').addEventListener('click', () => {
    resetHeap();
    [24, 16, 32, 12, 24, 16].forEach((sz) => allocateKB(sz));
    // Free every alternate block to illustrate external fragmentation
    allocBlocks.forEach((b) => { if (!b.free && b.id % 2 === 0) { b.free = true; b.id = 0; b.req = 0; } });
    if ($('allocStrategy').value === 'buddy') coalesceBuddy(); else coalesceLinear();
    renderHeap();
  });
  $('allocResetBtn').addEventListener('click', resetHeap);

  // Sync Controls
  $('philDeadlockBtn').addEventListener('click', () => {
    philMode = 'deadlock'; resetSync();
    // Synchronize timers so all 5 grab left fork together immediately!
    phils.forEach((p) => { p.state = 'HUNGRY'; p.timer = 0; });
    $('philDeadlockBtn').classList.add('active-sel');
    $('philSafeBtn').classList.remove('active-sel');
  });
  $('philSafeBtn').addEventListener('click', () => {
    philMode = 'safe'; resetSync();
    $('philSafeBtn').classList.add('active-sel');
    $('philDeadlockBtn').classList.remove('active-sel');
  });
  $('syncToggleBtn').addEventListener('click', () => {
    syncPaused = !syncPaused;
    $('syncToggleBtn').textContent = syncPaused ? '▶ Resume Sim' : '⏸ Pause Sim';
  });
  $('syncResetBtn').addEventListener('click', resetSync);

  // Banker's Controls
  $('bankSafePreset').addEventListener('click', () => setBankPreset('safe'));
  $('bankUnsafePreset').addEventListener('click', () => setBankPreset('unsafe'));
  $('bankTightPreset').addEventListener('click', () => setBankPreset('tight'));
  $('bankRunBtn').addEventListener('click', renderBankers);

  // FS Controls
  $('fsWriteBtn').addEventListener('click', () => writeFSFile($('fsName').value, Math.max(1, Math.min(9, Number($('fsBlocks').value) || 4)), false));
  $('fsCrashBtn').addEventListener('click', () => writeFSFile('crash_wal.log', 3, true));
  $('fsRecoverBtn').addEventListener('click', replayWAL);
  $('fsResetBtn').addEventListener('click', resetFS);

  // Disk & Trap Controls
  $('diskPolicy').addEventListener('change', () => { diskProg = 1.0; renderDisk(); });
  $('diskHead').addEventListener('change', () => { diskProg = 1.0; renderDisk(); });
  $('diskRunBtn').addEventListener('click', () => {
    clearInterval(diskAnim); diskProg = 0; renderDisk();
    diskAnim = setInterval(() => {
      diskProg = Math.min(1, diskProg + 0.04); renderDisk();
      if (diskProg >= 1) clearInterval(diskAnim);
    }, 35);
  });
  $('trapSyscallBtn').addEventListener('click', () => triggerTrap('syscall'));
  $('trapIrqBtn').addEventListener('click', () => triggerTrap('irq'));

  // Quiz Controls
  $('quizPrevBtn').addEventListener('click', () => { qIdx = (qIdx - 1 + QUIZ.length) % QUIZ.length; renderQuiz(); });
  $('quizNextBtn').addEventListener('click', () => { qIdx = (qIdx + 1) % QUIZ.length; renderQuiz(); });
  $('quizResetBtn').addEventListener('click', () => { qIdx = 0; qAnswered = Array(QUIZ.length).fill(-1); qStreak = 0; renderQuiz(); });

  window.addEventListener('resize', redrawActiveTab);

  // Initialize everything
  renderCPUTable();
  renderCPU();
  resetHeap();
  [28, 48, 12].forEach((sz) => allocateKB(sz));
  resetSync();
  setBankPreset('safe');
  resetFS();
  renderDisk();
  renderTrap();
  renderQuiz();

  // Live animation heartbeat for Concurrency Arena
  setInterval(() => {
    if (activeTab === 'sync') {
      stepConcurrency();
      drawConcurrency();
    }
  }, 60);
})();
