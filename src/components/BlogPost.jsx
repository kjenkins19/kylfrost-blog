import React from 'react';
import { MDXProvider } from '@mdx-js/react';
import Layout from './Layout.jsx';

const mdxComponents = {
  h1: (props) => <h1 className="prose text-3xl font-bold mb-6 text-black" {...props} />,
  h2: (props) => <h2 className="prose text-2xl font-semibold mb-4 text-black" {...props} />,
  h3: (props) => <h3 className="prose text-xl font-medium mb-3 text-black" {...props} />,
  p: (props) => <p className="prose mb-4 text-gray-800 leading-relaxed" {...props} />,
  a: (props) => <a className="prose text-primary hover:text-primary-dark underline" {...props} />,
  ul: (props) => <ul className="prose list-disc pl-6 mb-4" {...props} />,
  ol: (props) => <ol className="prose list-decimal pl-6 mb-4" {...props} />,
  li: (props) => <li className="prose mb-1" {...props} />,
  blockquote: (props) => (
    <blockquote className="prose border-l-4 border-primary-light pl-4 italic text-gray-700 mb-4" {...props} />
  ),
  code: (props) => {
    // Inline code (no className means it's inline)
    if (!props.className) {
      return (
        <code
          className="prose bg-gray-100 px-1 py-0.5 rounded text-sm font-mono text-red-600"
          {...props}
        />
      );
    }
    return <code {...props} />;
  },
  pre: (props) => (
    <pre
      tabIndex={0}
      className="prose bg-gray-900 text-white p-4 rounded-lg overflow-x-auto mb-4"
      {...props}
    />
  ),
};

const BlogPost = ({ title, description, date, rawLink, children }) => {
  const hasRawLink = typeof rawLink === 'string' && rawLink.trim().length > 0;

  return (
    <Layout
      title={`${title} - Kyle Jenkins`}
      description={description}
    >
      <article className="max-w-4xl mx-auto">
        <header className="mb-8 pb-8 border-b border-gray-200">
          <h1 className="text-3xl md:text-4xl font-bold text-black mb-4">{title}</h1>
          {date && (
            <div className="flex items-center text-gray-600">
              <time dateTime={date}>
                {new Date(date).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric'
                })}
              </time>
            </div>
          )}
        </header>

        <div className="prose max-w-none">
          <MDXProvider components={mdxComponents}>
            {children}
          </MDXProvider>
        </div>

        <footer className="mt-12 pt-8 border-t border-gray-200">
          {hasRawLink && (
            <p className="text-sm text-gray-600 italic text-center mb-6">
              This blog was refined with AI.{' '}
              <a
                href={rawLink}
                className="text-primary hover:text-primary-dark underline"
              >
                The raw blog is available here.
              </a>
            </p>
          )}
          <div className="text-center">
            <a
              href="/blogs/"
              className="inline-flex items-center text-primary hover:text-primary-dark font-medium transition-colors duration-200"
            >
              <svg
                className="mr-1 w-4 h-4"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 19l-7-7 7-7"
                />
              </svg>
              Back to All Posts
            </a>
          </div>
        </footer>
      </article>
    </Layout>
  );
};

export default BlogPost;
