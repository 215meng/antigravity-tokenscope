<script lang="ts">
  import { formatNumber } from '../lib/formatters';

  export let series: number[];

  $: points = series.length > 0 ? series : [0];
  $: maxValue = Math.max(...points, 1);
  $: bars = points.map((value) => ({
    value,
    height: Math.max(4, Math.round((value / maxValue) * 24))
  }));
</script>

<div class="sparkline" aria-hidden="true">
  {#each bars as bar}
    <span style="height: {bar.height}px" title={formatNumber(bar.value)}></span>
  {/each}
</div>

<style>
  .sparkline {
    display: flex;
    gap: 3px;
    align-items: flex-end;
    height: 24px;
  }
  .sparkline span {
    flex: 1;
    min-width: 4px;
    background: var(--accent);
    border-radius: 999px 999px 2px 2px;
    opacity: 0.78;
    transition: opacity 120ms ease;
  }
  .sparkline span:hover {
    opacity: 1;
  }
</style>
