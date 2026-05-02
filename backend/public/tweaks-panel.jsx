// Tweaks panel — global React components loaded by app.html via Babel standalone

function useTweaks(defaults) {
  const [values, setValues] = React.useState(defaults);
  const setTweak = (key, value) => setValues(prev => ({ ...prev, [key]: value }));
  return [values, setTweak];
}

function TweaksPanel({ title, children }) {
  const [open, setOpen] = React.useState(false);

  const btnStyle = {
    position: 'fixed', top: '10px', right: '168px', zIndex: 600,
    fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', fontWeight: '600',
    padding: '6px 12px', letterSpacing: '0.06em', textTransform: 'uppercase',
    cursor: 'pointer', transition: 'all 0.2s', border: 'none', height: '32px',
    background: open ? 'var(--accent)' : 'transparent',
    color: open ? '#fff' : 'var(--muted)',
    outline: '1px solid ' + (open ? 'var(--accent)' : 'var(--border)'),
    clipPath: 'polygon(0 0,calc(100% - 6px) 0,100% 6px,100% 100%,6px 100%,0 calc(100% - 6px))',
  };

  const panelStyle = {
    position: 'fixed', top: '60px', right: '168px', width: '232px',
    background: 'var(--surface)', border: '1px solid var(--border2)',
    boxShadow: '0 16px 48px rgba(0,0,0,0.55)', zIndex: 590,
    display: open ? 'flex' : 'none', flexDirection: 'column',
    maxHeight: 'calc(100vh - 80px)', overflowY: 'auto',
    clipPath: 'polygon(0 0,calc(100% - 10px) 0,100% 10px,100% 100%,10px 100%,0 calc(100% - 10px))',
  };

  return (
    <>
      <button style={btnStyle} onClick={() => setOpen(o => !o)}>
        {open ? '✕ Close' : '⚙ Tweaks'}
      </button>
      <div style={panelStyle}>
        <div style={{
          padding: '11px 16px', borderBottom: '1px solid var(--border)',
          fontFamily: "'JetBrains Mono', monospace", fontSize: '10px',
          fontWeight: '600', color: 'var(--muted)',
          textTransform: 'uppercase', letterSpacing: '0.08em', flexShrink: 0,
        }}>
          {title}
        </div>
        <div style={{ padding: '6px 0 10px' }}>{children}</div>
      </div>
    </>
  );
}

function TweakSection({ label }) {
  return (
    <div style={{
      padding: '10px 16px 3px', fontFamily: "'JetBrains Mono', monospace",
      fontSize: '9px', fontWeight: '600', color: 'var(--accent)',
      textTransform: 'uppercase', letterSpacing: '0.1em',
    }}>
      {label}
    </div>
  );
}

function TweakSelect({ label, value, options, onChange }) {
  return (
    <div style={{ padding: '4px 16px 6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <label style={{ fontSize: '11px', color: 'var(--muted)', fontFamily: "'Space Grotesk', sans-serif" }}>
        {label}
      </label>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{
          background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)',
          padding: '5px 8px', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace",
          outline: 'none', cursor: 'pointer', width: '100%',
        }}
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

function TweakSlider({ label, value, min, max, step, unit, onChange }) {
  return (
    <div style={{ padding: '4px 16px 6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <label style={{ fontSize: '11px', color: 'var(--muted)', fontFamily: "'Space Grotesk', sans-serif" }}>
          {label}
        </label>
        <span style={{ fontSize: '10px', color: 'var(--accent)', fontFamily: "'JetBrains Mono', monospace" }}>
          {value}{unit}
        </span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{ width: '100%', accentColor: 'var(--accent)', cursor: 'pointer' }}
      />
    </div>
  );
}

function TweakRadio({ label, value, options, onChange }) {
  return (
    <div style={{ padding: '4px 16px 6px', display: 'flex', flexDirection: 'column', gap: '5px' }}>
      <label style={{ fontSize: '11px', color: 'var(--muted)', fontFamily: "'Space Grotesk', sans-serif" }}>
        {label}
      </label>
      <div style={{ display: 'flex', gap: '5px' }}>
        {options.map(opt => (
          <button
            key={opt}
            onClick={() => onChange(opt)}
            style={{
              flex: 1, padding: '4px 0',
              fontFamily: "'JetBrains Mono', monospace", fontSize: '10px',
              background: value === opt ? 'var(--accent)' : 'var(--bg)',
              color: value === opt ? '#fff' : 'var(--muted)',
              border: '1px solid ' + (value === opt ? 'var(--accent)' : 'var(--border)'),
              cursor: 'pointer', transition: 'all 0.15s', textTransform: 'capitalize',
            }}
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

function TweakToggle({ label, value, onChange }) {
  return (
    <div
      style={{ padding: '6px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}
      onClick={() => onChange(!value)}
    >
      <label style={{ fontSize: '11px', color: 'var(--muted)', fontFamily: "'Space Grotesk', sans-serif", cursor: 'pointer' }}>
        {label}
      </label>
      <div style={{
        width: '32px', height: '18px', flexShrink: 0, borderRadius: '9px',
        background: value ? 'var(--accent)' : 'var(--border2)', position: 'relative', transition: 'background 0.2s',
      }}>
        <div style={{
          position: 'absolute', top: '3px', left: value ? '17px' : '3px',
          width: '12px', height: '12px', background: '#fff', borderRadius: '50%', transition: 'left 0.2s',
        }} />
      </div>
    </div>
  );
}
