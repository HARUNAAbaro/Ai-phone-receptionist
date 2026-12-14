import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, CalendarDays, Headphones, Settings, ClipboardList, PhoneOutgoing, UserRound } from "lucide-react";
import "./styles.css";

const iconMap: any = { calls: Headphones, calendar: CalendarDays, customers: UserRound, requests: ClipboardList, settings: Settings };

type Stats = { total:number; active:number; completed:number; missed:number; bookings:number; openRequests:number };

function App() {
  const [page, setPage] = useState("Overview");
  const [stats, setStats] = useState<Stats>({total:0,active:0,completed:0,missed:0,bookings:0,openRequests:0});
  const [calls, setCalls] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [config, setConfig] = useState<any>({});
  const [apiKey, setApiKey] = useState(localStorage.getItem("adminApiKey") ?? "");

  const headers = () => ({ "content-type":"application/json", "x-admin-api-key":apiKey });
  const get = async (path:string) => (await fetch(path,{headers:headers()})).json();

  const refresh = async () => {
    try {
      const dash = await get("/api/dashboard"); setStats(dash.stats ?? stats); setCalls(dash.recentCalls ?? []);
      if (page === "Customers") setCustomers(await get("/api/customers"));
      if (page === "Appointments") setAppointments(await get("/api/appointments"));
      if (page === "Requests") setRequests(await get("/api/requests"));
      if (page === "Settings") { setConfig(await get("/api/config") ?? {}); setServices(await get("/api/services")); }
    } catch (e) { console.error(e); }
  };

  useEffect(() => { localStorage.setItem("adminApiKey", apiKey); refresh(); }, [apiKey, page]);

  const nav = ["Overview","Calls","Appointments","Customers","Requests","Settings"];
  const saveConfig = async () => { await fetch("/api/config",{method:"PATCH",headers:headers(),body:JSON.stringify(config)}); };
  const outbound = async () => {
    const to = prompt("Phone number in E.164 format, e.g. +15551234567");
    if (!to) return;
    const r = await fetch("/api/calls/outbound",{method:"POST",headers:headers(),body:JSON.stringify({to})});
    alert(r.ok ? "Outbound call started" : "Call failed: " + JSON.stringify(await r.json()));
  };

  return <div className="app">
    <aside>
      <div className="brand"><div className="brandmark"><PhoneOutgoing size={20}/></div><div><b>Reception</b><span>AI Operations</span></div></div>
      <nav>{nav.map(n => <button key={n} className={page===n?"active":""} onClick={()=>setPage(n)}><span className="navicon">{n[0]}</span>{n}</button>)}</nav>
      <div className="aside-status"><i/>System operational</div>
    </aside>
    <main>
      <header><div><p>Operations / {page}</p><h1>{page}</h1></div><div className="header-actions"><input type="password" value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder="Admin API key"/><button className="primary" onClick={outbound}><PhoneOutgoing size={16}/> Start outbound call</button></div></header>
      {page === "Overview" && <>
        <div className="metrics">
          <Metric title="Total calls" value={stats.total} icon="calls" change="All time"/>
          <Metric title="Active calls" value={stats.active} icon="activity" change="Live now" live/>
          <Metric title="Completed" value={stats.completed} icon="calls" change="Successful calls"/>
          <Metric title="Open requests" value={stats.openRequests} icon="requests" change="Needs attention"/>
        </div>
        <section className="panel"><div className="panel-head"><div><h2>Recent calls</h2><p>Latest phone activity</p></div></div><CallTable calls={calls}/></section>
      </>}
      {page === "Calls" && <section className="panel"><div className="panel-head"><h2>Call history</h2></div><CallTable calls={calls}/></section>}
      {page === "Appointments" && <section className="panel"><div className="panel-head"><h2>Appointments</h2></div><table><thead><tr><th>Customer</th><th>Service</th><th>Start</th><th>Status</th></tr></thead><tbody>{appointments.map(a=><tr key={a.id}><td>{a.customer?.name || a.customer?.phone}</td><td>{a.service?.name}</td><td>{new Date(a.startsAt).toLocaleString()}</td><td><Status s={a.status}/></td></tr>)}</tbody></table></section>}
      {page === "Customers" && <section className="panel"><div className="panel-head"><h2>Customers</h2></div><table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Calls</th></tr></thead><tbody>{customers.map(c=><tr key={c.id}><td>{c.name || "Unknown"}</td><td>{c.phone}</td><td>{c.email || "—"}</td><td>{c.calls?.length ?? 0}</td></tr>)}</tbody></table></section>}
      {page === "Requests" && <section className="panel"><div className="panel-head"><h2>Service requests</h2></div><table><thead><tr><th>Department</th><th>Request</th><th>Priority</th><th>Status</th></tr></thead><tbody>{requests.map(r=><tr key={r.id}><td>{r.department}</td><td><b>{r.title}</b><small>{r.description}</small></td><td>{r.priority}</td><td><select defaultValue={r.status} onChange={async e=>{await fetch(`/api/requests/${r.id}`,{method:"PATCH",headers:headers(),body:JSON.stringify({status:e.target.value})});refresh();}}><option>pending</option><option>in-progress</option><option>completed</option><option>cancelled</option></select></td></tr>)}</tbody></table></section>}
      {page === "Settings" && <section className="settings"><div className="panel"><h2>Agent configuration</h2><label>Greeting<textarea value={config.greeting ?? ""} onChange={e=>setConfig({...config,greeting:e.target.value})}/></label><label>Operating instructions<textarea value={config.instructions ?? ""} onChange={e=>setConfig({...config,instructions:e.target.value})}/></label><label>Voice<select value={config.voice ?? "alloy"} onChange={e=>setConfig({...config,voice:e.target.value})}><option>alloy</option><option>ash</option><option>coral</option><option>sage</option><option>shimmer</option></select></label><label>Human transfer number<input value={config.transferNumber ?? ""} onChange={e=>setConfig({...config,transferNumber:e.target.value})}/></label><label className="check"><input type="checkbox" checked={config.smsEnabled ?? false} onChange={e=>setConfig({...config,smsEnabled:e.target.checked})}/> Enable SMS confirmations</label><button className="primary" onClick={saveConfig}>Save configuration</button></div><div className="panel"><h2>Services</h2>{services.map(s=><div className="service-row" key={s.id}><b>{s.name}</b><span>{s.department}</span><span>{s.duration} min</span></div>)}</div></section>}
    </main>
  </div>;
}

function Metric({title,value,change,live=false}:any){ return <div className="metric"><div className="metric-top"><span>{title}</span><Activity size={18}/></div><strong>{value}</strong><p className={live?"live":""}>{live&&<i/>}{change}</p></div> }
function Status({s}:any){ return <span className={`status ${s}`}>{s}</span> }
function CallTable({calls}:any){ return <table><thead><tr><th>Caller</th><th>Direction</th><th>Status</th><th>Intent</th><th>Started</th><th>Duration</th></tr></thead><tbody>{calls.map((c:any)=><tr key={c.id}><td><b>{c.customer?.name || c.fromNumber || "Unknown"}</b><small>{c.fromNumber}</small></td><td>{c.direction}</td><td><Status s={c.status}/></td><td>{c.intent || "—"}</td><td>{new Date(c.createdAt).toLocaleString()}</td><td>{c.duration ? `${Math.floor(c.duration/60)}m ${c.duration%60}s` : "—"}</td></tr>)}</tbody></table> }

createRoot(document.getElementById("root")!).render(<App/>);

