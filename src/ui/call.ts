/** Runs a command in the main process. Its error text is written for the user. */
export async function call<T>(name: string, input: object = {}): Promise<T> {
  const result = await window.movieFinder.invoke(name, input);
  if (!result.ok) throw new Error(result.error);
  return result.value as T;
}
