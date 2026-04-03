const { PDFParse } = require('pdf-parse');

// Extract text from PDF buffer
exports.extractTextFromPDF = async (buffer) => {
  let parser = null;
  try {
    parser = new PDFParse({ data: buffer });
    const data = await parser.getText();
    return data.text;
  } catch (error) {
    console.error('Error extracting text from PDF:', error);
    throw new Error('Failed to parse PDF file');
  } finally {
    if (parser) {
      await parser.destroy();
    }
  }
};
