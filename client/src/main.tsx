import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, Users, ScrollText, Settings, Phone, Sparkles, BookOpen } from "lucide-react";
import "./styles.css";

function App() {
  const [page, setPage] = useState("Overview");
  const [apiKey, setApiKey] = useState(localStorage.getItem("adminApiKey") ?? "");
  const [dashboard, setDashboard] = useState<any>({ stats: {}, recentCalls: [] });
  const [characters, setCharacters] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [calls, setCalls] = useState<any[]>([]);
  const [selectedCharacter, setSelectedCharacter] = useState<any>(null);
  const [memories, setMemories] = useState<any[]>([]);
  const headers = () => ({ "content-type": "application/json", "x-admin-api-key": apiKey });
  const get = async (path: string) => {
    try {
      const response = await fetch(path, { headers: headers() });
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  };

  const refresh = async () => {
    try {
      const dash = await get("/api/dashboard");
      if (dash) setDashboard(dash);
      const characterData = await get("/api/characters");
      if (Array.isArray(characterData)) setCharacters(characterData);
      const storyData = await get("/api/stories");
      if (Array.isArray(storyData)) setStories(storyData);
      const callData = await get("/api/calls");
      if (Array.isArray(callData)) setCalls(callData);
      if (selectedCharacter) {
        const memoryData = await get(`/api/characters/${selectedCharacter.id}/memories`);
        if (Array.isArray(memoryData)) setMemories(memoryData);
      }
    } catch (error) { console.error(error); }
  };

  useEffect(() => {
    localStorage.setItem("adminApiKey", apiKey);
    refresh();
  }, [apiKey, page]);

  const nav = [
    ["Overview", Activity],
    ["Characters", Users],
    ["Stories", ScrollText],
    ["Call analytics", Phone],
    ["Settings", Settings]
  ] as const;

  const saveCharacter = async () => {
    if (!selectedCharacter) return;
    await fetch(`/api/characters/${selectedCharacter.id}`, { method: "PATCH", headers: headers(), body: JSON.stringify(selectedCharacter) });
  };

  return <div className="app">
    <aside>
      <div className="brand"><div className="brandmark"><Sparkles size={20}/></div><div><b>Midnight</b><span>Voice NPC Studio</span></div></div>
      <nav>{nav.map(([name, Icon]) => <button key={name} className={page === name ? "active" : ""} onClick={() => setPage(name)}><Icon size={17}/>{name}</button>)}</nav>
      <div className="aside-status"><i/>Realtime engine ready</div>
    </aside>
    <main>
      <header>
        <div><p>Character operations / {page}</p><h1>{page}</h1></div>
        <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="Admin API key"/>
      </header>

      {page === "Overview" && <>
        <div className="metrics">
          <Metric title="Total calls" value={dashboard.stats?.total ?? 0} change="All time"/>
          <Metric title="Active calls" value={dashboard.stats?.active ?? 0} change="Live now" live/>
          <Metric title="Characters" value={characters.length} change="Deployed"/>
          <Metric title="Storylines" value={stories.length} change="Configured"/>
        </div>
        <section className="panel"><div className="panel-head"><div><h2>Recent character calls</h2><p>Live and historical interactions</p></div></div><CallTable calls={dashboard.recentCalls ?? calls}/></section>
      </>}

      {page === "Characters" && <div className="character-layout">
        <section className="panel character-list"><div className="panel-head"><h2>Characters</h2></div>
          {characters.map(c => <button key={c.id} className={selectedCharacter?.id === c.id ? "character-card selected" : "character-card"} onClick={() => setSelectedCharacter(c)}>
            <div className="avatar">{c.name?.slice(0, 1) || "C"}</div><div><b>{c.name}</b><span>{c._count?.callers ?? 0} callers · {c._count?.memories ?? 0} memories</span></div>
          </button>)}
          {!characters.length && <p className="empty">Run the seed to create Mara, or create a character through the API.</p>}
        </section>
        {selectedCharacter && <section className="panel character-editor">
          <div className="panel-head"><div><h2>{selectedCharacter.name}</h2><p>Identity and voice configuration</p></div></div>
          <div className="form-grid">
            <label>Name<input value={selectedCharacter.name ?? ""} onChange={e => setSelectedCharacter({...selectedCharacter, name:e.target.value})}/></label>
            <label>Voice<select value={selectedCharacter.voice ?? "sage"} onChange={e => setSelectedCharacter({...selectedCharacter, voice:e.target.value})}><option>sage</option><option>alloy</option><option>ash</option><option>coral</option><option>shimmer</option></select></label>
            <label>Greeting<textarea value={selectedCharacter.greeting ?? ""} onChange={e => setSelectedCharacter({...selectedCharacter, greeting:e.target.value})}/></label>
            <label>Backstory<textarea value={selectedCharacter.backstory ?? ""} onChange={e => setSelectedCharacter({...selectedCharacter, backstory:e.target.value})}/></label>
            <label>Restrictions<textarea value={selectedCharacter.restrictions ?? ""} onChange={e => setSelectedCharacter({...selectedCharacter, restrictions:e.target.value})}/></label>
            <label>Speaking speed<select value={selectedCharacter.speakingSpeed ?? "medium"} onChange={e => setSelectedCharacter({...selectedCharacter, speakingSpeed:e.target.value})}><option>slow</option><option>medium</option><option>fast</option></select></label>
            <label className="check"><input type="checkbox" checked={selectedCharacter.memoryEnabled ?? true} onChange={e => setSelectedCharacter({...selectedCharacter, memoryEnabled:e.target.checked})}/> Enable long-term memory</label>
          </div>
          <div className="panel-actions"><button className="primary" onClick={saveCharacter}>Save character</button></div>
        </section>}
      </div>}

      {page === "Stories" && <section className="panel">
        <div className="panel-head"><div><h2>Interactive stories</h2><p>Branching nodes and caller-driven endings</p></div></div>
        <div className="story-grid">{stories.map(story => <article className="story-card" key={story.id}>
          <div className="story-icon"><BookOpen size={22}/></div><b>{story.title}</b><p>{story.premise}</p>
          <div className="story-meta"><span>{story.nodes?.length ?? 0} nodes</span><span>{story._count?.progress ?? 0} active progress</span></div>
        </article>)}</div>
      </section>}

      {page === "Call analytics" && <section className="panel"><div className="panel-head"><h2>Call history</h2></div><CallTable calls={calls}/></section>}

      {page === "Settings" && <section className="panel settings-panel">
        <h2>Privacy and memory</h2>
        <p>Configure consent and retention for deployed characters from the Character editor and API. Recording consent must be configured per jurisdiction.</p>
        {selectedCharacter && <div className="memory-summary"><b>{selectedCharacter.name}</b><span>{memories.length} stored memories loaded</span></div>}
      </section>}
    </main>
  </div>;
}

function Metric({title, value, change, live=false}: any) {
  return <div className="metric"><div className="metric-top"><span>{title}</span><Activity size={18}/></div><strong>{value}</strong><p className={live ? "live" : ""}>{live && <i/>}{change}</p></div>;
}

function CallTable({calls}: any) {
  return <table><thead><tr><th>Caller</th><th>Status</th><th>Character intent</th><th>Duration</th><th>Summary</th></tr></thead><tbody>{calls.map((c:any)=><tr key={c.id}>
    <td><b>{c.customer?.name || c.fromNumber || "Unknown caller"}</b><small>{c.fromNumber}</small></td>
    <td><span className={`status ${c.status}`}>{c.status}</span></td>
    <td>{c.intent || "Conversation"}</td>
    <td>{c.duration ? `${Math.floor(c.duration/60)}m ${c.duration%60}s` : "—"}</td>
    <td><span className="summary">{c.summary || "Awaiting call summary"}</span></td>
  </tr>)}</tbody></table>;
}

createRoot(document.getElementById("root")!).render(<App/>);
