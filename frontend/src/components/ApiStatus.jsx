import { ApiError } from "../api/client.js";
import { useHealth } from "../api/hooks.js";

/** Small indicator that turns red when the backend can't be reached or is failing. */
export default function ApiStatus() {
  const { error, isError, isPending } = useHealth({ refetchInterval: 60_000 });

  if (isPending || !isError) return null;

  return (
    <p className="api-status" role="alert">
      {error instanceof ApiError
        ? "The server is having trouble right now. Changes may not save until it recovers."
        : "Can't reach the server. Changes won't be saved until it's back."}
    </p>
  );
}
