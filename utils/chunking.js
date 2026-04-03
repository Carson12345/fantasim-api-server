/**
 * Splits text into chunks with overlap.
 * @param {string} text - The text to split.
 * @param {number} [chunkSize=1000] - The maximum size of each chunk (in characters).
 * @param {number} [overlap=200] - The number of characters to overlap between chunks.
 * @returns {string[]} - An array of text chunks.
 */
function chunkText(text, chunkSize = 1000, overlap = 200) {
  if (!text) return [];
  
  const chunks = [];
  let startIndex = 0;
  const textLength = text.length;

  // Safety check to prevent infinite loops if params are bad
  if (chunkSize <= 0) chunkSize = 1000;
  if (overlap >= chunkSize) overlap = Math.floor(chunkSize / 2);

  while (startIndex < textLength) {
    let endIndex = startIndex + chunkSize;
    
    // If we're not at the end of the text, try to break at a space or newline
    if (endIndex < textLength) {
      // Look for the last newline within the chunk limit, but after start index
      let lastNewline = text.lastIndexOf('\n', endIndex);
      if (lastNewline > startIndex) {
        endIndex = lastNewline;
      } else {
        // If no newline, look for the last space
        let lastSpace = text.lastIndexOf(' ', endIndex);
        if (lastSpace > startIndex) {
          endIndex = lastSpace;
        }
      }
    } else {
      // Cap at text length
      endIndex = textLength;
    }

    const chunk = text.slice(startIndex, endIndex).trim();
    if (chunk) {
      chunks.push(chunk);
    }

    // Calculate next start index
    let nextStartIndex = endIndex - overlap;
    
    // If we reached the end, break
    if (endIndex >= textLength) break;

    // IMPORTANT: Ensure we always move forward
    // If overlap brings us back to or behind current start, force forward movement
    // This happens if a chunk is smaller than overlap (e.g. forced break at newline)
    if (nextStartIndex <= startIndex) {
        nextStartIndex = startIndex + 1; // Or ideally endIndex to avoid getting stuck, but overlap logic suggests moving back.
        // If chunk was just one word or very short, simple overlap math might fail.
        // Let's ensure nextStartIndex is at least startIndex + 1, but actually
        // if we couldn't find a break and just sliced, endIndex > startIndex is guaranteed.
        // The issue is if `endIndex - overlap` <= `startIndex`.
        
        // If the chunk created is smaller than the overlap, just start after this chunk
        if (endIndex - startIndex <= overlap) {
            nextStartIndex = endIndex;
        } else {
             // ensure progress
             nextStartIndex = Math.max(nextStartIndex, startIndex + 1);
        }
    }
    
    startIndex = nextStartIndex;
  }

  return chunks;
}

module.exports = { chunkText };
