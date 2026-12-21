<script lang="ts">
  import { i18n, locale } from '../lib/i18n';
</script>

<article class="analytical-card">
  <div class="card-header">
    <h2 class="section-title">{$i18n.aboutTitle}</h2>
    <div class="card-meta">{$i18n.aboutSubtitle}</div>
  </div>

  <div class="card-body">
    <div class="info-card">
      <ul class="info-list">
        {#each $i18n.aboutItems as item}
          <li>
            <span class="highlight">{item.label}</span>{$locale === 'en' ? ': ' : '：'}{item.text}
          </li>
        {/each}
      </ul>
    </div>
  </div>
</article>

<style>
  .analytical-card {
    background: var(--surface-glass);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: var(--shadow-elevated);
    position: relative;
    flex: 1;
  }
  .analytical-card::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--edge-highlight);
    opacity: 0.9;
    pointer-events: none;
  }
  .card-header {
    padding: 12px 16px;
    border-bottom: 1px solid var(--surface-line);
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .section-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--text-strong);
    letter-spacing: -0.01em;
  }
  .card-meta {
    font-size: 11px;
    color: var(--muted);
  }
  .card-body {
    padding: 14px 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    flex: 1;
  }
  .info-card {
    background: var(--surface-subtle);
    border: 1px solid var(--surface-line);
    border-radius: var(--radius-sm);
    padding: 12px;
    flex: 1;
  }
  .info-list {
    margin: 0;
    padding: 0 0 0 16px;
    font-size: 11.5px;
    color: var(--muted);
    line-height: 1.55;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .highlight {
    color: var(--text-strong);
    font-weight: 600;
  }
</style>
