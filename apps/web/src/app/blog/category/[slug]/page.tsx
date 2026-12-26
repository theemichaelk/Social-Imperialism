import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BlogCategoryView } from '@/components/BlogCategoryView';
import {
  BLOG_CATEGORY_LIST,
  BLOG_CATEGORIES,
  getPostsByCategory,
  isBlogCategorySlug,
} from '@/lib/blogCategories';

type Props = { params: { slug: string } };

export function generateStaticParams() {
  return BLOG_CATEGORY_LIST.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!isBlogCategorySlug(params.slug)) return { title: 'Category not found' };
  const cat = BLOG_CATEGORIES[params.slug];
  return {
    title: `${cat.label} | Social Imperialism Blog`,
    description: cat.description,
    alternates: { canonical: `/blog/category/${cat.slug}` },
  };
}

export default function BlogCategoryPage({ params }: Props) {
  if (!isBlogCategorySlug(params.slug)) notFound();
  const cat = BLOG_CATEGORIES[params.slug];
  const posts = getPostsByCategory(cat.slug);
  return <BlogCategoryView category={cat} posts={posts} />;
}
