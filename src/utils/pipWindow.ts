export interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

export function cloneStylesIntoPipWindow(sourceDoc: Document, pipDoc: Document): void {
  // Sync <html> classes (e.g. .dark) and language
  pipDoc.documentElement.lang = sourceDoc.documentElement.lang || 'en';
  pipDoc.documentElement.className = sourceDoc.documentElement.className;

  // Clone <link rel="stylesheet"> and <style> elements from source head
  const headNodes = sourceDoc.head.querySelectorAll('link[rel="stylesheet"], style');
  headNodes.forEach((node) => {
    if (node.tagName === 'LINK') {
      const sourceLink = node as HTMLLinkElement;
      const link = pipDoc.createElement('link');
      link.rel = 'stylesheet';
      link.href = sourceLink.href;
      pipDoc.head.appendChild(link);
    } else if (node.tagName === 'STYLE') {
      const style = pipDoc.createElement('style');
      style.textContent = node.textContent;
      pipDoc.head.appendChild(style);
    }
  });

  // Fallback: copy any dynamic CSSStyleSheet rules not present in DOM <style> text
  for (const sheet of Array.from(sourceDoc.styleSheets)) {
    try {
      if (sheet.ownerNode && sheet.ownerNode.nodeName === 'STYLE' && !sheet.ownerNode.textContent) {
        const cssText = Array.from(sheet.cssRules)
          .map((rule) => rule.cssText)
          .join('\n');
        if (cssText) {
          const style = pipDoc.createElement('style');
          style.textContent = cssText;
          pipDoc.head.appendChild(style);
        }
      }
    } catch {
      // Cross-origin stylesheets are already cloned via <link rel="stylesheet">
    }
  }
}

export function createPipMountContainer(pipWindow: Window, title = 'SnapTray — Today'): HTMLElement {
  const pipDoc = pipWindow.document;
  pipDoc.title = title;
  pipDoc.body.className =
    'm-0 overflow-hidden antialiased bg-[#f7f8fa] text-slate-900 dark:bg-[#0b0d12] dark:text-slate-100';

  const container = pipDoc.createElement('div');
  container.id = 'snaptray-pip-root';
  container.className = 'h-screen w-screen overflow-hidden';
  pipDoc.body.appendChild(container);
  return container;
}
