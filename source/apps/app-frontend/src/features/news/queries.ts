import type { NewsArticle } from '@modrinth/ui'
import { queryOptions } from '@tanstack/vue-query'

import bundledFeed from '../../../../frontend/src/public/news/feed/articles.json'

type FeedArticle = Omit<NewsArticle, 'path'> & { link: string }

function toNews(articles: FeedArticle[]): NewsArticle[] {
	return articles
		.filter(
			(article) =>
				article.link.startsWith('https://modrinth.com/news/article/') &&
				!/\b(hosting|server-play|server-management|server-launch|modrinth servers)\b/i.test(
					`${article.link} ${article.title} ${article.summary}`,
				),
		)
		.slice(0, 20)
		.map(({ link, ...article }) => ({ ...article, path: link }))
}

export function newsArticlesQueryOptions() {
	return queryOptions({
		queryKey: ['vochdemo', 'modrinth-news'],
		placeholderData: () => toNews(bundledFeed.articles),
		queryFn: async ({ signal }) => {
			try {
				const response = await fetch('https://modrinth.com/news/feed/articles.json', { signal })
				if (!response.ok) throw new Error(`HTTP ${response.status}`)
				const feed: { articles: FeedArticle[] } = await response.json()
				return toNews(feed.articles)
			} catch (error) {
				if (signal.aborted) throw error
				return toNews(bundledFeed.articles)
			}
		},
		staleTime: 30 * 60_000,
		retry: false,
		refetchOnWindowFocus: false,
	})
}
