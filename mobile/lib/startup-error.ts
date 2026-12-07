interface StartupQueryResult {
  data: unknown;
  error: unknown;
}

export function getBlockingStartupError(
  results: readonly StartupQueryResult[],
): unknown | null {
  const failedWithoutData = results.find(
    (result) => result.data === undefined && result.error != null,
  );
  return failedWithoutData?.error ?? null;
}
