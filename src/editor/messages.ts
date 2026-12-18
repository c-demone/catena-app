/** catena checks the text as a temporary file next to the manifest: name the manifest instead. */
export function tidy(message: string, rel: string): string {
  return message.replace(/"?[^"\s]*\.catena-api-[^"\s]*?\.ya?ml"?/g, rel)
}
