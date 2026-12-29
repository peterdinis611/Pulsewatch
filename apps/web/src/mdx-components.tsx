import type { AnchorHTMLAttributes, HTMLAttributes, TableHTMLAttributes } from "react";
import { Link } from "react-router-dom";
import type { MDXComponents } from "mdx/types";

function DocsLink({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  if (href?.startsWith("/")) {
    return (
      <Link to={href} {...props}>
        {children}
      </Link>
    );
  }
  if (href?.startsWith("#")) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  }
  return (
    <a href={href} rel="noreferrer" target="_blank" {...props}>
      {children}
    </a>
  );
}

export function getMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    a: DocsLink,
    h2: ({ id, children, ...props }: HTMLAttributes<HTMLHeadingElement>) => (
      <h2 id={id} {...props}>
        {children}
      </h2>
    ),
    h3: ({ id, children, ...props }: HTMLAttributes<HTMLHeadingElement>) => (
      <h3 id={id} {...props}>
        {children}
      </h3>
    ),
    table: (props: TableHTMLAttributes<HTMLTableElement>) => (
      <div className="docs-table">
        <table {...props} />
      </div>
    ),
    pre: (props: HTMLAttributes<HTMLPreElement>) => <pre className="docs-code" {...props} />,
    ...components,
  };
}
