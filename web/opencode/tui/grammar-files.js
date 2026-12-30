import { cachedAssets } from '../assets.js';

globalThis.fetch = cachedAssets(globalThis.fetch.bind(globalThis));
const text = new TextDecoder();

export class DownloadUtils {
  static async downloadOrLoad(source) {
    const response = await fetch(source).catch((error) => error);
    if (!response.ok) return { error: `${source} ${response.status ?? response.message}` };
    return { content: new Uint8Array(await response.arrayBuffer()), filePath: source };
  }

  static async fetchHighlightQueries(sources) {
    const found = await Promise.all(sources.map(async (source) => {
      const { content, error } = await this.downloadOrLoad(source);
      if (error) console.warn(error);
      return content ? text.decode(content) : '';
    }));
    return found.filter((query) => query.trim()).join('\n');
  }
}
