<script lang="ts">
  let { data, form } = $props();
</script>

<svelte:head>
  <title>Confirm your subscription</title>
</svelte:head>

<h1>Confirm your subscription</h1>

{#if form?.subscribed}
  <p>You are subscribed. Thank you.</p>
{:else}
  {#if form?.message}
    <p role="alert">{form.message}</p>
  {/if}
  <form method="POST">
    <input type="hidden" name="token" value={data.token} />
    <button type="submit">Confirm my subscription</button>
  </form>
{/if}
