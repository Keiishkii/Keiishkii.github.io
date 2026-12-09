# For previewing the site locally:
#   bundle config set --local path vendor/bundle    (once: installs into this project, no sudo)
#   bundle install                                  (once, and after changing this file)
#   bundle exec jekyll serve --livereload           (then open http://localhost:4000/)
#
# GitHub Pages builds the live site with its own Jekyll and plugins, so this file only affects the
# local preview. The "github-pages" gem would match GitHub exactly, but it pins Jekyll 3.9, which
# doesn't run on Ruby 3.4 or newer; Jekyll 4 builds this site the same way.
source "https://rubygems.org"

gem "jekyll", "~> 4.4"
gem "webrick"      # the server used by "jekyll serve"
gem "bigdecimal"   # no longer built into Ruby (3.4+), but still used by Jekyll's templates

group :jekyll_plugins do
  gem "jekyll-redirect-from"
  gem "jekyll-sitemap"
end
