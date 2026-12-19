import { linkParagraphs } from '@/weblap/lib/postText';

export default function LinkedText({ text, className, linkClassName, ...rest }) {
  return (
    <div className={className} {...rest}>
      {linkParagraphs(text).map((lines, i) => (
        <p key={i}>
          {lines.map((parts, j) => (
            <span key={j}>
              {j > 0 && <br />}
              {parts.map((part, k) => part.href
                ? <a key={k} className={linkClassName} href={part.href} target="_blank" rel="noopener noreferrer nofollow" title={part.href}>{part.label}</a>
                : <span key={k}>{part.text}</span>)}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}
