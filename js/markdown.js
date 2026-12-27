export function escapeHtml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function renderDeliverableMarkdown(rawText) {
    const codeBlocks = [];
    const stash = (lang, code) => {
        codeBlocks.push({ lang: lang || 'code', code: code.replace(/\n$/, '') });
        return `\n@@CODEBLOCK_${codeBlocks.length - 1}@@\n`;
    };
    let text = String(rawText || '').replace(/\r\n/g, '\n')
        .replace(/```([a-zA-Z0-9_.+#-]*)[ \t]*\n?([\s\S]*?)```/g, (_, lang, code) => stash(lang, code))
        .replace(/```([a-zA-Z0-9_.+#-]*)[ \t]*\n?([\s\S]*)$/, (_, lang, code) => stash(lang, code));

    text = escapeHtml(text);
    text = text.replace(/`([^`\n]+)`/g, '<code class="inline">$1</code>');
    text = text.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    text = text.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    text = text.replace(/^# (.+)$/gm, '<h1>$1</h1>');
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    const lines = text.split('\n');
    let html = '', listTag = '', tableRows = [];
    const flushList = () => { if (listTag) { html += `</${listTag}>`; listTag = ''; } };
    const flushTable = () => {
        if (tableRows.length === 0) return;
        const cleanRows = tableRows.filter(r => !/^\|?[\s:-]+\|[\s|:-]*$/.test(r));
        if (cleanRows.length > 0) {
            html += '<table>';
            cleanRows.forEach((row, rIdx) => {
                const cells = row.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
                const tag = rIdx === 0 ? 'th' : 'td';
                html += '<tr>' + cells.map(c => `<${tag}>${c}</${tag}>`).join('') + '</tr>';
            });
            html += '</table>';
        }
        tableRows = [];
    };

    for (const line of lines) {
        const t = line.trim();
        if (t.startsWith('|') && t.endsWith('|')) {
            flushList(); tableRows.push(t); continue;
        }
        flushTable();

        if (t.startsWith('@@CODEBLOCK_')) {
            flushList(); html += t;
        } else if (/^[-*•]\s+/.test(t)) {
            if (listTag !== 'ul') { flushList(); html += '<ul>'; listTag = 'ul'; }
            html += `<li>${t.replace(/^[-*•]\s+/, '')}</li>`;
        } else if (/^\d+\.\s+/.test(t)) {
            if (listTag !== 'ol') { flushList(); html += '<ol>'; listTag = 'ol'; }
            html += `<li>${t.replace(/^\d+\.\s+/, '')}</li>`;
        } else if (t.startsWith('<h')) {
            flushList(); html += t;
        } else if (t === '') {
            flushList();
        } else {
            flushList(); html += `<p>${t}</p>`;
        }
    }
    flushList(); flushTable();

    html = html.replace(/@@CODEBLOCK_(\d+)@@/g, (_, idxStr) => {
        const block = codeBlocks[Number(idxStr)];
        return `<div class="code-wrap"><div class="code-top"><span>${escapeHtml(block.lang)}</span><button class="code-copy-mini" data-code-idx="${idxStr}">Salin Kode</button></div><pre><code>${escapeHtml(block.code)}</code></pre></div>`;
    });
    return { html, codeBlocks };
}
