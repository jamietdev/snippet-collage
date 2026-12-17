/**
 * A copy of a picked or dropped file, held in memory.
 *
 * A File from a file picker or a drop only points at the file on disk. Safari's
 * photo picker hands over temporary copies that the system deletes later, and
 * people move or delete files too; reading one afterwards fails (in Safari,
 * "NotFoundError: The object can not be found here."), so Touch up, Reset and
 * Save file broke for photos added earlier in the visit. Safari's IndexedDB
 * copy stays tied to the original file until the page is reloaded, so only a
 * copy in memory is safe for the rest of the visit.
 */
export async function inMemory(file: File): Promise<File> {
  return new File([await file.arrayBuffer()], file.name, { type: file.type, lastModified: file.lastModified })
}
