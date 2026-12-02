'use client';

import { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../lib/admin-api';

type View = 'overview' | 'reviews' | 'publishing' | 'safety' | 'projects' | 'audit' | 'settings';
type Status = 'In Review' | 'Changes Requested' | 'Approved' | 'Rejected' | 'Published';
type Submission = { id: string; title: string; studio: string; subject: string; age: string; status: Status; summary: string; objective: string; scores: number[]; reviewer?: string };
type Audit = { time: string; actor: string; action: string; target: string; result: string };

const initial: Submission[] = [
  { id: 'S-908', title: 'Brain Quest', studio: 'BrightPath Games', subject: 'Science · Biology', age: '9–12', status: 'In Review', summary: 'Game giải đố về não bộ và hệ thần kinh; 4 learning objectives.', objective: 'Người chơi phân biệt được 3 vùng chức năng cơ bản của não.', scores: [4, 4, 5, 4, 3] },
  { id: 'S-905', title: 'Code Creator', studio: 'PixelSeed Studio', subject: 'Technology · Coding', age: '12–15', status: 'Changes Requested', summary: 'Game học tư duy lập trình qua câu đố kéo-thả.', objective: 'Người chơi xây chuỗi lệnh có điều kiện và vòng lặp.', scores: [3, 5, 4, 3, 2] },
  { id: 'S-901', title: 'Money Master', studio: 'NorthStar Lab', subject: 'Financial literacy', age: '15+', status: 'In Review', summary: 'Mô phỏng lập ngân sách và ra quyết định chi tiêu.', objective: 'Người chơi phân biệt chi phí cố định và biến đổi.', scores: [4, 4, 4, 4, 4] },
];

const rubric = ['Learning objective clarity', 'Content accuracy', 'Age appropriateness', 'Gameplay & feedback', 'Accessibility'];
const checklist = ['IP ownership declaration received', 'Safety metadata completed', 'No third-party tracker in build', 'Build hash and malware scan verified'];
const nav: { id: View; label: string; icon: string; group: string }[] = [
  { id: 'overview', label: 'Dashboard', icon: '▦', group: 'OVERVIEW' },
  { id: 'reviews', label: 'Game Review Queue', icon: '◈', group: 'CURATION' },
  { id: 'publishing', label: 'Publish Approval', icon: '✓', group: 'CURATION' },
  { id: 'safety', label: 'Reports & Safety', icon: '⚑', group: 'CURATION' },
  { id: 'projects', label: 'Projects & Milestones', icon: '◇', group: 'LAUNCHPAD' },
  { id: 'audit', label: 'Audit Log', icon: '≡', group: 'GOVERNANCE' },
  { id: 'settings', label: 'Settings & Flags', icon: '⚙', group: 'GOVERNANCE' },
];
const labels: Record<View, string> = { overview: 'Dashboard', reviews: 'Game Review Queue', publishing: 'Publish Approval', safety: 'Reports & Safety', projects: 'Projects & Milestones', audit: 'Audit Log', settings: 'Settings & Flags' };

function StatusPill({ status }: { status: string }) {
  const kind = status === 'Approved' || status === 'Published' || status === 'Accepted' ? 'green' : status === 'In Review' ? 'blue' : status === 'Changes Requested' || status === 'Under review' ? 'amber' : status === 'Rejected' || status === 'High' ? 'red' : 'gray';
  return <span className={`pill ${kind}`}>{status}</span>;
}

export default function AdminPage() {
  const [view, setView] = useState<View>('overview');
  const [items, setItems] = useState<Submission[]>(initial);
  const [selected, setSelected] = useState('S-908');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [noConflict, setNoConflict] = useState(false);
  const [scores, setScores] = useState<number[]>([4, 4, 5, 4, 3]);
  const [audit, setAudit] = useState<Audit[]>([
    { time: '21:14:02', actor: 'reviewer.03', action: 'review.assigned', target: 'submission:S-908', result: 'Success' },
    { time: '20:48:31', actor: 'admin.01', action: 'project.display_approved', target: 'project:P-101', result: 'Success' },
    { time: '20:05:12', actor: 'system', action: 'funding.execution_check', target: 'environment:staging', result: 'Blocked' },
  ]);
  const [toast, setToast] = useState('');
  const [milestone, setMilestone] = useState('Under review');
  const [apiConnected, setApiConnected] = useState(false);
  const [apiMessage, setApiMessage] = useState('Đang kiểm tra kết nối API…');

  useEffect(() => {
    const controller = new AbortController();
    adminApi<{ items: Array<Record<string, unknown>> }>('/submissions', { signal: controller.signal })
      .then(({ items }) => {
        const mapped: Submission[] = items.map((row) => {
          const status = String(row.status ?? 'submitted');
          const labels: Record<string, Status> = { submitted: 'In Review', in_review: 'In Review', changes_requested: 'Changes Requested', approved: 'Approved', rejected: 'Rejected', published: 'Published' };
          const goals = Array.isArray(row.learning_goals) ? row.learning_goals : [];
          const tags = Array.isArray(row.subject_tags) ? row.subject_tags : [];
          return {
            id: String(row.submission_id), title: String(row.title ?? 'Untitled game'),
            studio: String(row.studio_name ?? 'Unverified studio'), subject: tags.map(String).join(' · ') || 'Game submission',
            age: String((row.audience as Record<string, unknown> | undefined)?.age_band ?? 'Not specified'),
            status: labels[status] ?? 'In Review', summary: String(row.summary ?? row.description ?? 'No summary provided.'),
            objective: goals.map((goal) => typeof goal === 'string' ? goal : JSON.stringify(goal)).join(' · ') || 'Learning objective not provided.',
            scores: [4, 4, 4, 4, 4], reviewer: undefined,
          };
        });
        setItems(mapped);
        if (mapped[0]) { setSelected(mapped[0].id); setScores(mapped[0].scores); }
        setApiConnected(true);
        setApiMessage('Connected · data loaded from API');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setApiConnected(false);
        setApiMessage(error instanceof Error ? error.message : 'API unavailable; demo data shown.');
      });
    return () => controller.abort();
  }, []);

  const active = items.find((item) => item.id === selected) ?? items[0];
  const filtered = useMemo(() => items.filter((item) =>
    (filter === 'all' || item.status === filter) &&
    `${item.title} ${item.studio}`.toLowerCase().includes(search.toLowerCase())
  ), [items, filter, search]);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(''), 2800);
  }
  function record(action: string, target: string, result = 'Recorded (demo)') {
    setAudit((current) => [{ time: new Date().toLocaleTimeString('vi-VN'), actor: 'admin.demo', action, target, result }, ...current]);
  }
  async function decide(action: 'accept' | 'changes' | 'reject') {
    if (!active) return;
    if (!noConflict) return notify('Xác nhận không có xung đột lợi ích trước khi quyết định.');
    if (!checklist.every((_, index) => checks[`${active.id}-${index}`])) return notify('Hoàn thành checklist an toàn trước khi quyết định.');
    if (action === 'accept' && scores.some((score) => score < 3)) return notify('Không thể Accept: có rubric dưới ngưỡng 3/5.');
    const reason = window.prompt('Ghi lý do / evidence (tối thiểu 10 ký tự):')?.trim() ?? '';
    if (reason.length < 10) return notify('Cần nhập lý do cụ thể (ít nhất 10 ký tự).');
    const status: Status = action === 'accept' ? 'Approved' : action === 'reject' ? 'Rejected' : 'Changes Requested';
    if (apiConnected) {
      const decision = action === 'accept' ? 'accept' : action === 'reject' ? 'reject' : 'request_changes';
      try {
        await adminApi(`/submissions/${active.id}/review`, { method: 'POST', body: JSON.stringify({
          decision, reason, conflict_declared: true,
          scores: { learning_objective: scores[0], content_accuracy: scores[1], age_appropriateness: scores[2], gameplay_feedback: scores[3], accessibility: scores[4] },
          checklist: { ip_ownership: true, safety_metadata: true, tracker_review: true, build_scan: true },
        }) });
      } catch (error) { return notify(error instanceof Error ? error.message : 'Không lưu được review.'); }
    }
    setItems((current) => current.map((item) => item.id === active.id ? { ...item, status, scores, reviewer: apiConnected ? 'reviewer.current' : 'reviewer.demo' } : item));
    record(`review.${action}`, `submission:${active.id}`);
    notify(`Đã lưu quyết định demo cho ${active.title}.`);
  }
  async function publish(item: Submission) {
    if (item.status !== 'Approved') return notify('Chỉ phiên bản đã được duyệt mới có thể publish.');
    if (apiConnected) {
      const reason = window.prompt('Publication rationale (ít nhất 10 ký tự):')?.trim() ?? '';
      if (reason.length < 10) return notify('Cần nhập lý do publish cụ thể.');
      try { await adminApi(`/submissions/${item.id}/publish`, { method: 'POST', body: JSON.stringify({ reason }) }); }
      catch (error) { return notify(error instanceof Error ? error.message : 'Không publish được.'); }
    }
    setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: 'Published' } : entry));
    record('game.version_published', `submission:${item.id}`);
    notify(`${item.title} đã publish trong dữ liệu demo.`);
  }
  function selectItem(item: Submission) {
    setSelected(item.id);
    setScores([...item.scores]);
    setNoConflict(false);
  }

  return (
    <main className="admin-shell">
      <aside className="sidebar">
        <a className="brand" href="/"><span className="brand-mark">G9</span><span>GAME9K<small>CONTROL CENTER</small></span></a>
        <div className="env"><i /> STAGING ENVIRONMENT<strong>Funding execution: LOCKED</strong></div>
        {['OVERVIEW', 'CURATION', 'LAUNCHPAD', 'GOVERNANCE'].map((group) => (
          <div className="nav-group" key={group}><p>{group}</p>
            {nav.filter((item) => item.group === group).map((item) => (
              <button key={item.id} className={view === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setView(item.id)}>
                <span className="nav-icon">{item.icon}</span>{item.label}
                {item.id === 'reviews' && <span className="nav-count">{items.filter((x) => x.status === 'In Review' || x.status === 'Changes Requested').length}</span>}
              </button>
            ))}
          </div>
        ))}
        <div className="sidebar-foot">GAME9K Admin CMS<br />MVP · Local demo data</div>
      </aside>

      <section className="main-area">
        <header className="topbar"><div className="breadcrumb">GAME9K <span>/</span> {labels[view]}</div><div className="top-actions"><span className="role">REVIEWER VIEW</span><span className="avatar">AD</span></div></header>
        <div className="page-content">
          <div className="notice" role="status">{apiConnected ? apiMessage : `DEMO MODE · ${apiMessage}`}</div>
          {view === 'overview' && <>
            <div className="page-heading"><div><p className="eyebrow">OPERATIONS OVERVIEW</p><h1>Good evening, Admin</h1><p className="subheading">Tình trạng kiểm duyệt, an toàn cộng đồng và Launchpad.</p></div><button className="button primary" onClick={() => setView('reviews')}>Open review queue <span>→</span></button></div>
            <div className="stats">
              <Stat label="Pending submissions" value={String(items.filter((x) => x.status === 'In Review' || x.status === 'Changes Requested').length).padStart(2, '0')} note="Needs reviewer action" />
              <Stat label="Safety reports" value="03" note="1 high severity" />
              <Stat label="Milestones to review" value="04" note="2 due this week" />
              <Stat label="Funding execution" value="LOCKED" note="MVP policy enforced" alert />
            </div>
            <div className="columns">
              <div className="panel"><PanelTitle title="Priority review tasks" extra="Queue snapshot" /><div className="queue">{items.filter((x) => x.status !== 'Published').map((item) => <QueueRow key={item.id} item={item} selected={false} onClick={() => { selectItem(item); setView('reviews'); }} />)}</div></div>
              <div className="panel"><PanelTitle title="Governance controls" extra="Healthy" /><Control label="Launchpad payment execution" detail="MVP hard lock" value="OFF" /><Control label="Token / investment issuance" detail="No routes or contracts exposed" value="OFF" /><Control label="XP ledger mutation" detail="Append-only DB policy" value="ON" good /><Control label="Reviewer conflict gate" detail="Required before decision" value="ON" good /></div>
            </div>
          </>}

          {view === 'reviews' && <>
            <div className="page-heading"><div><p className="eyebrow">CURATION / SUBMISSIONS</p><h1>Game Review Queue</h1><p className="subheading">Đánh giá chất lượng giáo dục, trải nghiệm, quyền IP và an toàn trước khi xuất bản.</p></div><StatusPill status="Reviewer workspace" /></div>
            <div className="columns review-columns">
              <div className="panel"><div className="toolbar"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search game or studio…" aria-label="Search submissions" /><select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter status"><option value="all">All statuses</option><option>In Review</option><option>Changes Requested</option><option>Approved</option><option>Published</option></select></div>
                <div className="queue">{filtered.map((item) => <QueueRow key={item.id} item={item} selected={item.id === selected} onClick={() => selectItem(item)} />)}{filtered.length === 0 && <p className="empty">No submissions match this filter.</p>}</div>
              </div>
              <div className="panel workbench">
                {active ? <><div className="workbench-title"><div><p className="eyebrow">{active.id} · REVIEW WORKBENCH</p><h2>{active.title}</h2><p className="muted">{active.studio} · {active.age} · {active.subject}</p></div><StatusPill status={active.status} /></div>
                  <p className="summary">{active.summary}</p><div className="objective"><small>LEARNING OBJECTIVE</small><strong>{active.objective}</strong></div>
                  <div className="section-heading"><h3>Education & UX rubric</h3><small>Score 1–5</small></div>
                  <div className="rubric">{rubric.map((criterion, index) => <label key={criterion}>{criterion}<select value={scores[index]} onChange={(e) => setScores((old) => old.map((score, i) => i === index ? Number(e.target.value) : score))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} / 5</option>)}</select></label>)}</div>
                  <div className="section-heading"><h3>Safety & compliance checklist</h3><small>All mandatory</small></div>
                  <div className="checklist">{checklist.map((text, index) => <label key={text}><input type="checkbox" checked={!!checks[`${active.id}-${index}`]} onChange={(e) => setChecks((old) => ({ ...old, [`${active.id}-${index}`]: e.target.checked }))} />{text}</label>)}</div>
                  <div className="notice">Reviewer phải khai báo xung đột lợi ích. Publish là quyền riêng của approver độc lập.</div>
                  <label className="conflict"><input type="checkbox" checked={noConflict} onChange={(e) => setNoConflict(e.target.checked)} /> Tôi xác nhận không có xung đột lợi ích với studio/dự án này.</label>
                  <div className="decision-actions"><button className="button success" onClick={() => decide('accept')}>Accept</button><button className="button secondary" onClick={() => decide('changes')}>Request changes</button><button className="button danger" onClick={() => decide('reject')}>Reject</button></div>
                  <p className="footnote">Quyết định chỉ thay đổi dữ liệu demo trong trình duyệt; chưa gọi API.</p>
                </> : <p className="empty">Select a submission.</p>}
              </div>
            </div>
          </>}

          {view === 'publishing' && <><PageTitle eyebrow="CURATION / SECOND-LEVEL CONTROL" title="Publish Approval" subtitle="Chỉ approver độc lập mới được đưa phiên bản đã duyệt vào catalog. Reviewer và creator không thể tự publish." /><div className="panel"><div className="notice">MVP demo: production cần kiểm tra user ID, role và scope ở backend; không cho phép self-approval.</div><Table headers={['Submission', 'Studio', 'Reviewer', 'Review status', 'Publish action']}>{items.filter((x) => x.status === 'Approved').map((item) => <tr key={item.id}><td><b>{item.title}</b><small>{item.id}</small></td><td>{item.studio}</td><td>{item.reviewer ?? 'reviewer.demo'}</td><td><StatusPill status={item.status} /></td><td><button className="button success small-button" onClick={() => publish(item)}>Publish version</button></td></tr>)}</Table>{items.every((x) => x.status !== 'Approved') && <p className="empty">No approved submissions waiting for publication.</p>}</div></>}

          {view === 'safety' && <><PageTitle eyebrow="TRUST & SAFETY" title="Reports & Safety" subtitle="Tiếp nhận, phân loại, xử lý và lưu vết các báo cáo." /><div className="panel"><Table headers={['Report', 'Target', 'Severity', 'Status', 'Action']}>{[['R-2048', 'Game chat: Team Mission', 'High', 'Open'], ['R-2046', 'Game asset: Brain Quest', 'Normal', 'Assigned'], ['R-2041', 'Creator update', 'Normal', 'Open']].map(([id, target, severity, status]) => <tr key={id}><td>#{id}</td><td>{target}</td><td><StatusPill status={severity} /></td><td>{status}</td><td><button className="button secondary small-button" onClick={() => notify('Đã mở hồ sơ báo cáo mẫu.')}>Review</button></td></tr>)}</Table></div></>}

          {view === 'projects' && <><div className="page-heading"><div><p className="eyebrow">LAUNCHPAD WORKFLOW</p><h1>Projects & Milestones</h1><p className="subheading">Xác minh bằng chứng theo version. Public showcase không có nghĩa là đã huy động vốn.</p></div><StatusPill status="Financial execution locked" /></div><div className="columns"><div className="panel"><PanelTitle title="Project: Brain Quest" extra="Public showcase" /><p className="muted">BrightPath Games · Current version: 0.5 Alpha</p><div className="milestone"><div className="milestone-top"><b>Milestone 02 · Learning loop alpha</b><StatusPill status={milestone} /></div><p>Acceptance: 3 learning objectives, progress save/load, educator test evidence.</p><div className="progress"><span /></div><small>Evidence: alpha-build-0.5.zip · educator-test-summary.pdf</small><div className="decision-actions"><button className="button success" onClick={() => { setMilestone('Accepted'); record('milestone.accepted', 'milestone:M-02'); notify('Milestone accepted in demo. No disbursement.'); }}>Accept evidence</button><button className="button secondary" onClick={() => { setMilestone('Changes Requested'); record('milestone.changes_requested', 'milestone:M-02'); notify('Changes requested in demo.'); }}>Request changes</button></div></div><div className="notice">Milestone verification does not trigger payment or automatic disbursement.</div></div><div className="panel"><PanelTitle title="Version timeline" extra="Version-linked" />{[['v0.1 Prototype', 'Verified'], ['v0.5 Alpha', milestone], ['v0.9 Beta', 'Planned'], ['v1.0 Launch', 'Planned']].map(([version, state]) => <div className="timeline" key={version}><b>{version}</b><StatusPill status={state} /><small>Evidence and acceptance criteria linked to this version.</small></div>)}</div></div></>}

          {view === 'audit' && <><PageTitle eyebrow="GOVERNANCE" title="Audit Log" subtitle="Nhật ký mô phỏng append-only. Bản MVP này lưu state tại client; production phải ghi audit ở backend." /><div className="panel"><Table headers={['Time', 'Actor', 'Action', 'Object', 'Result']}>{audit.map((entry, i) => <tr key={i}><td>{entry.time}</td><td>{entry.actor}</td><td>{entry.action}</td><td>{entry.target}</td><td><StatusPill status={entry.result} /></td></tr>)}</Table></div></>}

          {view === 'settings' && <><PageTitle eyebrow="PLATFORM CONTROLS" title="Settings & Feature Flags" subtitle="Các cờ nhạy cảm chỉ đọc trong prototype; không có thao tác bật funding." /><div className="panel"><Control label="launchpad.funding_execution" detail="Locked by deployment and database policy for MVP" value="DISABLED" /><Control label="launchpad.interest_registration" detail="Non-binding interest only" value="ENABLED" good /><Control label="loyalty.server_authoritative_xp" detail="Client cannot assign XP" value="ENABLED" good /><Control label="curation.two_person_publish" detail="Review and publish use separate permissions" value="ENABLED" good /></div></>}
        </div>
      </section>
      {toast && <div className="toast" role="status">{toast}</div>}
      <style jsx global>{`
        :root{--navy:var(--color-ink);--blue:var(--color-accent);--green:var(--color-success-ink);--purple:var(--color-accent-ink);--ink:var(--color-ink);--muted:var(--color-muted);--line:var(--color-rule);--bg:var(--color-paper)}
        *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--font-body)}button,input,select{font:inherit}button{cursor:pointer}
        .admin-shell{min-height:100vh;display:grid;grid-template-columns:248px minmax(0,1fr)}.sidebar{background:var(--navy);color:var(--color-paper-hi);padding:22px 15px;display:flex;flex-direction:column;gap:20px;min-height:100vh}.brand{display:flex;align-items:center;gap:10px;padding:3px 8px;color:white;text-decoration:none;font-weight:850;letter-spacing:.5px;font-size:20px}.brand small{display:block;font-size:9px;color:var(--color-paper-3);letter-spacing:1.8px;margin-top:4px}.brand-mark{display:grid;place-items:center;background:var(--color-accent);width:35px;height:35px;border-radius:10px;font-size:13px}.env{margin:0 6px;background:var(--color-paper-2);border:1px solid var(--color-rule-strong);border-radius:10px;padding:11px;font-size:10px;color:var(--color-muted);letter-spacing:.5px}.env i{display:inline-block;width:6px;height:6px;background:var(--color-success-ink);border-radius:50%;margin-right:6px}.env strong{display:block;color:var(--color-paper-hi);margin-top:6px;font-size:11px}.nav-group p{font-size:9px;letter-spacing:1.5px;color:var(--color-muted);padding:0 10px;margin:12px 0 6px}.nav-item{display:flex;align-items:center;gap:10px;width:100%;background:transparent;border:0;color:var(--color-ink-2);text-align:left;margin:2px 0;padding:11px 10px;border-radius:8px;font-size:12px}.nav-item:hover,.nav-item.active{background:var(--color-paper-3);color:var(--color-paper-hi)}.nav-icon{font-size:16px;width:18px;text-align:center}.nav-count{margin-left:auto;font-size:10px;background:var(--color-paper-3);padding:3px 7px;border-radius:20px}.sidebar-foot{margin-top:auto;padding:12px 10px;color:var(--color-muted);font-size:10px;line-height:1.7;border-top:1px solid var(--color-rule)}.main-area{min-width:0}.topbar{height:68px;background:var(--color-paper-hi);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 30px;position:sticky;top:0;z-index:5}.breadcrumb{font-size:12px;color:var(--muted)}.breadcrumb span{padding:0 8px;color:var(--color-muted)}.top-actions{display:flex;gap:12px;align-items:center}.role{font-size:10px;padding:7px 10px;background:var(--color-paper-2);border-radius:20px;color:var(--color-ink);font-weight:750;letter-spacing:.5px}.avatar{height:32px;width:32px;border-radius:50%;background:var(--color-paper-3);display:grid;place-items:center;font-size:11px;font-weight:800;color:var(--color-ink)}.page-content{padding:28px 30px;max-width:1500px;margin:auto}.page-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;margin-bottom:22px}.eyebrow{font-size:9px;letter-spacing:1.6px;color:var(--blue);font-weight:800;margin:0 0 7px}.page-heading h1{font-size:25px;margin:0 0 7px;letter-spacing:-.5px}.subheading{color:var(--muted);font-size:12px;line-height:1.6;margin:0}.button{border:0;border-radius:8px;padding:10px 13px;font-weight:700;font-size:11px;white-space:nowrap}.button.primary{background:var(--blue);color:white}.button.success{background:var(--green);color:white}.button.secondary{background:var(--color-paper-2);color:var(--color-ink)}.button.danger{background:var(--color-danger-bg);color:var(--color-danger-ink)}.small-button{padding:7px 10px}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:18px}.stat,.panel{background:var(--color-paper-hi);border:1px solid var(--line);border-radius:13px}.stat{padding:16px}.stat small{font-size:10px;color:var(--muted)}.stat strong{display:block;font-size:25px;margin:9px 0 3px}.stat strong.alert{font-size:18px;color:var(--color-danger-ink)}.stat span{font-size:10px;color:var(--green)}.columns{display:grid;grid-template-columns:1.35fr 1fr;gap:16px}.panel{padding:17px;min-width:0}.panel-title{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px}.panel-title h2{font-size:14px;margin:0}.panel-title span{font-size:9px;color:var(--muted)}.control{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--color-rule)}.control:last-child{border-bottom:0}.control b{display:block;font-size:11px}.control small{display:block;font-size:10px;color:var(--muted);margin-top:4px}.pill{display:inline-flex;align-items:center;border-radius:20px;padding:5px 8px;font-size:9px;font-weight:750;white-space:nowrap;background:var(--color-paper-2);color:var(--color-muted)}.pill.blue{background:var(--color-paper-2);color:var(--color-ink)}.pill.green{background:var(--color-success-bg);color:var(--color-success-ink)}.pill.amber{background:var(--color-paper-hi)1db;color:var(--color-accent-ink)}.pill.red{background:var(--color-danger-bg);color:var(--color-danger-ink)}.pill.gray{background:var(--color-paper-2);color:var(--color-muted)}.queue{display:flex;flex-direction:column;gap:8px}.queue-row{display:grid;grid-template-columns:42px minmax(0,1fr) auto;gap:10px;align-items:center;border:1px solid var(--line);border-radius:9px;padding:10px;cursor:pointer;background:white;text-align:left;width:100%;color:inherit}.queue-row:hover,.queue-row.selected{border-color:var(--color-rule-strong);background:var(--color-paper-2)}.thumb{height:40px;width:42px;border-radius:8px;background:var(--color-paper-3);display:grid;place-items:center;color:var(--color-paper-hi);font-size:13px;font-weight:800}.queue-name{font-size:11px;font-weight:750}.queue-meta{font-size:9px;color:var(--muted);margin-top:4px;line-height:1.5}.toolbar{display:flex;gap:8px;margin-bottom:12px}.toolbar input,.toolbar select{min-width:0;width:50%;border:1px solid var(--line);border-radius:8px;padding:10px;background:var(--color-paper-hi);color:var(--ink);font-size:11px}.review-columns{grid-template-columns:minmax(270px,.85fr) minmax(400px,1.5fr);align-items:start}.workbench-title{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.workbench-title h2{font-size:19px;margin:4px 0}.muted{font-size:10px;color:var(--muted);margin:0}.summary{font-size:11px;line-height:1.6;color:var(--color-ink-2);margin:14px 0}.objective{border:1px solid var(--line);border-radius:8px;padding:11px;margin:12px 0 16px}.objective small{display:block;color:var(--muted);font-size:9px;margin-bottom:6px}.objective strong{font-size:11px;line-height:1.5}.section-heading{display:flex;justify-content:space-between;align-items:center;margin:16px 0 10px}.section-heading h3{font-size:12px;margin:0}.section-heading small{font-size:9px;color:var(--muted)}.rubric{display:grid;gap:8px}.rubric label{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:10px}.rubric select{border:1px solid var(--line);border-radius:7px;padding:7px;background:white;font-size:10px}.checklist{display:grid;gap:9px}.checklist label,.conflict{display:flex;gap:8px;align-items:flex-start;font-size:10px;line-height:1.4}.checklist input,.conflict input{accent-color:var(--green);margin:1px 0 0}.notice{padding:10px 12px;border-radius:8px;background:var(--color-paper-hi)7e9;color:var(--color-accent-ink);border:1px solid var(--color-rule);font-size:10px;line-height:1.5;margin:13px 0}.decision-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:13px}.footnote{font-size:9px;color:var(--muted);line-height:1.5;margin:10px 0 0}.empty{padding:25px;text-align:center;color:var(--muted);font-size:11px}.panel table{width:100%;border-collapse:collapse;font-size:11px}.panel th{text-align:left;color:var(--muted);font-size:9px;background:var(--color-paper-2)}.panel th,.panel td{padding:11px 9px;border-bottom:1px solid var(--line);vertical-align:middle}.panel td small{display:block;color:var(--muted);margin-top:4px;font-size:9px}.panel td b{font-size:11px}.panel .notice{margin-top:0}.milestone{border:1px solid var(--line);border-radius:10px;padding:14px;margin-top:15px}.milestone-top{display:flex;align-items:center;justify-content:space-between;gap:10px}.milestone-top b{font-size:12px}.milestone p{font-size:10px;color:var(--muted);line-height:1.6}.progress{height:7px;background:var(--color-paper-2);border-radius:10px;overflow:hidden;margin:12px 0}.progress span{display:block;height:100%;background:var(--green);width:58%}.milestone>small{font-size:9px;color:var(--muted)}.timeline{padding:13px 0;border-bottom:1px solid var(--line);display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center}.timeline:last-child{border:0}.timeline b{font-size:11px}.timeline small{grid-column:1/-1;color:var(--muted);font-size:10px}.toast{position:fixed;right:22px;bottom:22px;background:var(--color-ink);color:var(--color-paper-hi);padding:13px 17px;border-radius:10px;box-shadow:var(--shadow-sheet);z-index:20;font-size:12px;max-width:360px}.subheading{max-width:760px}.review-columns .panel{overflow:hidden}@media(max-width:1120px){.admin-shell{grid-template-columns:215px minmax(0,1fr)}.page-content{padding:24px 18px}.columns{grid-template-columns:1fr}.review-columns{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:760px){.admin-shell{display:block}.sidebar{min-height:0;padding:12px;position:sticky;top:0;z-index:10}.brand{padding:0}.env,.nav-group,.sidebar-foot{display:none}.sidebar:after{content:'Use desktop navigation to access all sections';font-size:10px;color:var(--color-paper-3)}.topbar{height:56px;padding:0 15px}.page-content{padding:20px 13px}.page-heading{display:block}.page-heading>.button{margin-top:14px}.stats{gap:9px}.stat{padding:12px}.stat strong{font-size:21px}.stat strong.alert{font-size:15px}.toolbar{flex-direction:column}.toolbar input,.toolbar select{width:100%}.queue-row{grid-template-columns:38px minmax(0,1fr)}.queue-row>.pill{grid-column:2;justify-self:start}.panel{padding:13px}.panel table{min-width:620px}.panel:has(table){overflow-x:auto}.role{display:none}}

        .admin-shell{background:var(--color-paper);color:var(--color-ink)}
        .sidebar{background:var(--color-ink);color:var(--color-paper-hi);border-right:1px solid var(--color-rule)}
        .brand{font-family:var(--font-display);font-weight:400;letter-spacing:-.03em}
        .brand-mark{border-radius:3px;background:var(--color-accent);color:var(--color-accent-ink)}
        .env,.nav-item,.nav-count,.role,.avatar{border-radius:3px}
        .nav-item.active,.nav-item:hover{background:var(--color-paper-3);color:var(--color-ink)}
        .topbar{background:var(--color-paper-hi);border-color:var(--color-rule)}
        .page-heading h1{font-family:var(--font-display);font-size:34px;font-weight:400;letter-spacing:-.035em}
        .stat,.panel{background:var(--color-paper-hi);border:1px solid var(--color-rule);border-radius:3px;box-shadow:none}
        .panel-title h2,.milestone-top b,.timeline b{font-family:var(--font-display);font-size:19px;font-weight:400}
        .button{border-radius:3px;border:1px solid var(--color-ink)}
        .button.primary{background:var(--color-accent);color:var(--color-accent-ink)}
        .button.success{background:var(--color-success-ink);color:var(--color-paper-hi)}
        .button.secondary{background:var(--color-paper-2);color:var(--color-ink)}
        .button.danger{background:var(--color-danger-bg);color:var(--color-danger-ink)}
        .queue-row,.objective,.milestone,.notice{border-radius:3px}
        .queue-row{background:var(--color-paper-hi);border-color:var(--color-rule)}
        .queue-row:hover,.queue-row.selected{border-color:var(--color-accent);background:var(--color-paper-2)}
        .thumb{background:var(--color-paper-3);color:var(--color-ink);border-radius:3px}
        .toolbar input,.toolbar select,.rubric select{background:var(--color-paper-hi);color:var(--color-ink);border-radius:3px}
        .notice{background:var(--color-paper-2);color:var(--color-ink-2);border-color:var(--color-rule)}
        .toast{background:var(--color-ink);color:var(--color-paper-hi);border-radius:3px;box-shadow:var(--shadow-sheet)}
        .pill{border-radius:3px;background:var(--color-paper-2);color:var(--color-muted)}
        .pill.green{background:var(--color-success-bg);color:var(--color-success-ink)}
        .pill.red{background:var(--color-danger-bg);color:var(--color-danger-ink)}
        .pill.blue,.pill.amber{background:var(--color-paper-2);color:var(--color-ink)}
        .nav-item:focus-visible,.button:focus-visible,.queue-row:focus-visible{outline:2px solid var(--color-focus);outline-offset:3px}
        @media(prefers-reduced-motion:reduce){*,*::before,*::after{transition-duration:.01ms!important;animation-duration:.01ms!important}}
      `}</style>
    </main>
  );
}

function Stat({ label, value, note, alert = false }: { label: string; value: string; note: string; alert?: boolean }) {
  return <div className="stat"><small>{label}</small><strong className={alert ? 'alert' : ''}>{value}</strong><span>{note}</span></div>;
}
function PanelTitle({ title, extra }: { title: string; extra: string }) {
  return <div className="panel-title"><h2>{title}</h2><span>{extra}</span></div>;
}
function QueueRow({ item, selected, onClick }: { item: Submission; selected: boolean; onClick: () => void }) {
  return <button className={selected ? 'queue-row selected' : 'queue-row'} onClick={onClick}><span className="thumb">{item.title.split(' ').map((part) => part[0]).join('').slice(0, 2)}</span><span><span className="queue-name">{item.title}</span><span className="queue-meta">{item.studio} · {item.subject}<br />{item.id}</span></span><StatusPill status={item.status} /></button>;
}
function Control({ label, detail, value, good = false }: { label: string; detail: string; value: string; good?: boolean }) {
  return <div className="control"><div><b>{label}</b><small>{detail}</small></div><StatusPill status={good ? 'Enabled' : value} /></div>;
}
function PageTitle({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  return <div className="page-heading"><div><h1>{title}</h1><p className="subheading">{subtitle}</p></div></div>;
}
function Table({ headers, children }: { headers: string[]; children: React.ReactNode }) {
  return <table><thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{children}</tbody></table>;
}
