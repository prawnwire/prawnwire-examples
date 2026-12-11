defmodule E2E.Report do
  @moduledoc "Counts the checks, keeps the failures and the server logs, and remembers the processes to stop."

  def start, do: Agent.start_link(fn -> %{checks: 0, failures: [], logs: [], pids: []} end, name: __MODULE__)

  def check(name, ok?, detail) do
    Agent.update(__MODULE__, fn state ->
      state = %{state | checks: state.checks + 1}
      if ok?, do: state, else: %{state | failures: [name <> ": " <> to_string(detail) | state.failures]}
    end)

    IO.puts(if(ok?, do: "ok   ", else: "FAIL ") <> name)
  end

  def log(line), do: Agent.update(__MODULE__, &%{&1 | logs: [line | &1.logs]})
  def track(os_pid), do: Agent.update(__MODULE__, &%{&1 | pids: [os_pid | &1.pids]})

  @doc "Stops every process the harness started."
  def stop_all do
    for pid <- Agent.get(__MODULE__, & &1.pids), do: System.cmd("kill", ["-9", Integer.to_string(pid)], stderr_to_stdout: true)
    :ok
  end

  @doc "Prints the outcome and returns the exit code."
  def finish do
    state = Agent.get(__MODULE__, & &1)

    if state.failures == [] do
      IO.puts("e2e: all #{state.checks} checks passed")
      0
    else
      IO.puts("\nserver logs:\n" <> (state.logs |> Enum.reverse() |> Enum.join("\n")))
      IO.puts("e2e: FAILED, #{length(state.failures)} of #{state.checks} checks")
      for failure <- Enum.reverse(state.failures), do: IO.puts("  - " <> failure)
      1
    end
  end
end
