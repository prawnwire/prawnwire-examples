<script lang="ts">
  let { children } = $props();
</script>

<main>
  {@render children()}
</main>

<style>
  main {
    max-width: 44rem;
    margin: 2rem auto;
    padding: 0 1rem;
    font-family: system-ui, sans-serif;
    line-height: 1.5;
  }
  :global(pre) {
    overflow-x: auto;
    padding: 0.75rem;
    background: #f4f4f5;
  }
</style>
