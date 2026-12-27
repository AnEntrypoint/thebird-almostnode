export const CHUNK = 32 * 1024 * 1024;

export const APPS = {
  pdfcraft: { title: 'PDFCraft', desc: 'Read, edit and sign PDF files', colors: ['#ef4444', '#7f1d1d'], opens: ['pdf'], cli: true },
  gridcraft: { title: 'GridCraft', desc: 'Spreadsheets', colors: ['#22c55e', '#14532d'], opens: ['xlsx', 'xlsm', 'xlsb', 'xls', 'ods', 'csv', 'tsv'], cli: true },
  wordcraft: { title: 'WordCraft', desc: 'Documents', colors: ['#3b82f6', '#1e3a8a'], opens: ['docx', 'docm', 'dotx', 'dotm', 'doc', 'odt', 'rtf'], cli: true },
  deckcraft: { title: 'DeckCraft', desc: 'Presentations', colors: ['#f97316', '#7c2d12'], opens: ['pptx', 'potx', 'ppsx', 'ppt', 'deckcraft'], cli: true },
  photocraft: { title: 'PhotoCraft', desc: 'Photo editing with layers', colors: ['#06b6d4', '#164e63'], opens: ['pcraft', 'psd', 'psb', 'png', 'jpg', 'jpeg', 'webp', 'tif', 'tiff', 'bmp', 'gif'], query: '', saves: /\.(pcraft|psd|psb)$/ },
  vectorcraft: { title: 'VectorCraft', desc: 'Vector illustration', colors: ['#d946ef', '#4a044e'], opens: ['vectorcraft', 'svg', 'ai', 'eps'] },
  cadcraft: { title: 'CADCraft', desc: 'Technical drawings', colors: ['#0ea5e9', '#0c4a6e'], opens: ['dxf', 'dwg'], cli: true },
  filmcraft: { title: 'FilmCraft', desc: 'Video editing', colors: ['#f59e0b', '#451a03'], opens: ['fcproj', 'mp4', 'm4v', 'mov', 'mkv', 'webm'], cli: true, saves: /\.fcproj$/, linked: /"path":("\/files\/(?:[^"\\]|\\.)+")/g, plays: true },
  soundcraft: { title: 'SoundCraft', desc: 'Audio editing', colors: ['#14b8a6', '#134e4a'], opens: ['scraftz', 'wav', 'aif', 'aiff', 'flac', 'mp3', 'mid'], query: '?empty', saves: /\.scraftz$/, cli: true, plays: true },
  figcraft: { title: 'FigCraft', desc: 'Interface design', colors: ['#f43f5e', '#4c0519'], opens: ['figcraft', 'fig', 'sketch', 'jam'] },
  designcraft: { title: 'DesignCraft', desc: 'Page layout for print and screen', colors: ['#ec4899', '#831843'], opens: ['designcraft', 'idml', 'indd', 'indt'], query: '', saves: /\.designcraft$/ },
  effectcraft: { title: 'EffectCraft', desc: 'Motion graphics and visual effects', colors: ['#8b5cf6', '#3b0764'], opens: ['ecproj'], query: '?nosw', saves: /\.ecproj$/, plays: true },
  lightcraft: { title: 'LightCraft', desc: 'A photo library and raw developer', colors: ['#eab308', '#422006'], opens: ['dng', 'arw', 'cr2', 'cr3', 'nef', 'raf', 'orf', 'rw2', 'pef', 'heic'] },
};

export const appFor = (path) => {
  const [, extension] = /\.([^./]+)$/.exec(path.toLowerCase()) ?? [];
  return Object.keys(APPS).find((app) => APPS[app].opens.includes(extension));
};
