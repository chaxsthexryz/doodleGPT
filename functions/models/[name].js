// dev branch only: models.tackii.com answers browsers on tackii.com, not on *.pages.dev.
const NAMES = ['hand.npz', 'sketch.npz', 'words.npz']

export async function onRequestGet({ params, request }) {
  if (!NAMES.includes(params.name)) return new Response('Not found', { status: 404 })
  const from = await fetch(`https://models.tackii.com/${params.name}${new URL(request.url).search}`)
  const headers = new Headers(from.headers)
  headers.set('Cache-Control', 'public, max-age=86400')
  return new Response(from.body, { status: from.status, headers })
}
