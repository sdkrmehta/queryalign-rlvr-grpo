import React from 'react';
import {
  Cpu,
  Shield,
  Layers,
  Sparkles,
  Zap,
} from 'lucide-react';
import { BENCHMARK_SUMMARY } from '../data/benchmarkData';

const SpecRow: React.FC<{
  label: string;
  value: React.ReactNode;
  valueStyle?: React.CSSProperties;
}> = ({ label, value, valueStyle }) => (
  <div className="qa-kv-row">
    <span style={{ color: 'var(--qa-text-muted)' }}>{label}</span>
    <span className="qa-kv-value" style={valueStyle}>
      {value}
    </span>
  </div>
);

export const ModelInfoPage: React.FC = () => {
  return (
    <div className="qa-page-container" style={{ maxWidth: '1280px' }}>
      {/* Header Banner */}
      <div className="qa-section-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '8px',
              backgroundColor: 'var(--qa-accent-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--qa-accent)',
              border: '1px solid rgba(129, 150, 255, 0.3)',
              flexShrink: 0,
            }}
          >
            <Cpu size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: '20px', fontWeight: 800 }}>Model Specifications & RLVR Architecture</h1>
            <p style={{ fontSize: '12px', color: 'var(--qa-text-muted)', marginTop: '2px' }}>
              Technical design, QLoRA adapter hyperparameters, GRPO reinforcement learning policy, and SQLite sandbox defense.
            </p>
          </div>
        </div>
      </div>

      {/* Grid: 4 Core Architectural Modules */}
      <div className="qa-grid-cards-lg">
        {/* Module 1: Base Model & Fine-Tuning */}
        <div
          className="qa-section-card"
          style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Layers size={18} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
            <h2 style={{ fontSize: '15px', fontWeight: 700 }}>Base Foundation Model & QLoRA</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
            <SpecRow label="Base Model" value="Qwen/Qwen2.5-Coder-1.5B-Instruct" />
            <SpecRow label="Parameters" value="1.54 Billion" />
            <SpecRow label="QLoRA Rank (r)" value="16" />
            <SpecRow label="QLoRA Alpha (α)" value="16 (Scaling = 1.0)" />
            <SpecRow label="Target Modules" value="All Linear (q, k, v, o, gate, up, down)" />
            <SpecRow
              label="Adapter SHA-256"
              value={`${BENCHMARK_SUMMARY.adapterSha256.substring(0, 24)}...`}
              valueStyle={{ fontSize: '10px' }}
            />
          </div>
        </div>

        {/* Module 2: GRPO Policy Optimization */}
        <div
          className="qa-section-card"
          style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Zap size={18} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
            <h2 style={{ fontSize: '15px', fontWeight: 700 }}>GRPO (Group Relative Policy Optimization)</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
            <SpecRow label="Group Size (G)" value="8 Candidates per Query" />
            <SpecRow label="Exploration Sampling" value="T = 0.8, top_p = 0.95" />
            <SpecRow label="Advantage Formulation" value="Group Normalized: (R - μ) / σ" />
            <SpecRow
              label="Critic Elimination"
              value="100% Value Model-Free"
              valueStyle={{ fontFamily: 'inherit', color: 'var(--qa-success)' }}
            />
            <SpecRow label="KL Divergence Term" value="Token-level penalty vs SFT Ref" />
            <SpecRow label="Optimization Steps" value="100 Iterations" />
          </div>
        </div>

        {/* Module 3: Verifiable Reward Verification */}
        <div
          className="qa-section-card"
          style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={18} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
            <h2 style={{ fontSize: '15px', fontWeight: 700 }}>Verifiable Reward Formulation</h2>
          </div>

          <p style={{ fontSize: '12px', color: 'var(--qa-text-muted)' }}>
            Traditional RLHF uses black-box LLM judges that introduce hallucination loops. QueryAlign replaces judges with 100% mathematical verifiers:
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
            <div style={{ padding: '8px', backgroundColor: 'var(--qa-bg-elevated)', borderRadius: '4px', border: '1px solid var(--qa-border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--qa-accent)', fontFamily: 'var(--qa-font-mono)' }}>R_fmt &isin; [-0.50, +0.20]</div>
              <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)' }}>Strict regex validation of &lt;sql&gt;...&lt;/sql&gt; enclosure.</div>
            </div>
            <div style={{ padding: '8px', backgroundColor: 'var(--qa-bg-elevated)', borderRadius: '4px', border: '1px solid var(--qa-border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--qa-accent)', fontFamily: 'var(--qa-font-mono)' }}>R_ast &isin; [0.00, +0.20]</div>
              <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)' }}>SQLGlot AST parse validation. Strict read-only query policy.</div>
            </div>
            <div style={{ padding: '8px', backgroundColor: 'var(--qa-bg-elevated)', borderRadius: '4px', border: '1px solid var(--qa-border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--qa-accent)', fontFamily: 'var(--qa-font-mono)' }}>R_exec &isin; [-0.20, +0.30]</div>
              <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)' }}>Sandbox execution without runtime errors or deadline timeouts.</div>
            </div>
            <div style={{ padding: '8px', backgroundColor: 'var(--qa-bg-elevated)', borderRadius: '4px', border: '1px solid var(--qa-border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--qa-accent)', fontFamily: 'var(--qa-font-mono)' }}>R_result &isin; [0.00, +1.00]</div>
              <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)' }}>Multiset tuple hash equality against verified ground-truth.</div>
            </div>
            <div style={{ padding: '8px', backgroundColor: 'var(--qa-bg-elevated)', borderRadius: '4px', border: '1px solid var(--qa-border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--qa-accent)', fontFamily: 'var(--qa-font-mono)' }}>R_eff &isin; [0.00, +0.30] (Package Composite Only)</div>
              <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)' }}>Correctness-gated latency efficiency bonus in composite reward (inactive in NB3 4-reward run).</div>
            </div>
          </div>
        </div>

        {/* Module 4: SQLite Sandbox & Security Isolation */}
        <div
          className="qa-section-card"
          style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Shield size={18} color="var(--qa-success)" style={{ flexShrink: 0 }} />
            <h2 style={{ fontSize: '15px', fontWeight: 700 }}>Deterministic Sandbox Security</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
            <SpecRow label="URI Mode" value="file:?mode=ro" />
            <SpecRow label="PRAGMA Enforcement" value="PRAGMA query_only = ON" />
            <SpecRow
              label="C-Authorizer Hook"
              value="sqlite3_set_authorizer Active"
              valueStyle={{ fontFamily: 'inherit', color: 'var(--qa-success)' }}
            />
            <SpecRow label="Denied Operations" value="INSERT, UPDATE, DELETE, ATTACH" />
            <SpecRow label="Watchdog Instruction Limit" value="2.0s Deadline via progress_handler" />
            <SpecRow label="Max Bounded Rows" value="5,000 Rows Hard Limit" />
          </div>
        </div>
      </div>
    </div>
  );
};
