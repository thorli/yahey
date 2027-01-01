#!/usr/bin/env sh
# Builds the images of one release from its tag, not from the working folder, and
# writes the files for the GitHub release to dev/rel-<version>/.
#
#   scripts/build-release.sh v1.0.0          builds images, archives and SHA256SUMS
#   scripts/build-release.sh v1.0.0 --push   also uploads the image to ghcr.io, once the tag is on GitHub
#
# --push needs "docker login ghcr.io" with a token that has write:packages.
set -eu

tag=${1:?usage: build-release.sh <tag> [--push]}
case ${2:-} in ''|--push) ;; *) echo "Unknown option $2." >&2; exit 1 ;; esac
image=ghcr.io/thorli/yahey
version=${tag#v}

cd "$(git rev-parse --show-toplevel)"
git rev-parse --verify --quiet "refs/tags/$tag^{commit}" >/dev/null || { echo "Tag $tag does not exist." >&2; exit 1; }
# The tag goes to GitHub only after the tests there passed, so without it the image is not ready for everyone.
if [ "${2:-}" = "--push" ]; then
  remote=$(git ls-remote https://github.com/thorli/yahey.git "refs/tags/$tag" | cut -f1)
  [ "$remote" = "$(git rev-parse "refs/tags/$tag")" ] || { echo "Not uploaded: $tag is not on GitHub or differs from the local tag." >&2; exit 1; }
fi
for file in package.json apps/server/src/app.ts README.md "docs/release-notes/$version.md"; do
  git grep -qF -e "$version" "refs/tags/$tag" -- "$file" || { echo "$file in $tag does not mention $version." >&2; exit 1; }
done

# build <buildx options>: the build context is exactly the content of the tag.
build() { git archive "refs/tags/$tag" | docker buildx build "$@" -; }

out=dev/rel-$version
mkdir -p "$out"
for arch in amd64 arm64; do
  name=yahey-$version-$arch.tar
  build --platform "linux/$arch" -t "yahey:$version-$arch" --load
  # Two steps, not a pipe: sh would not notice a failing "docker save" in front of gzip.
  docker save -o "$out/$name" "yahey:$version-$arch"
  gzip -f "$out/$name"
done
(cd "$out" && sha256sum "yahey-$version-amd64.tar.gz" "yahey-$version-arm64.tar.gz" > SHA256SUMS)
echo "Release files are in $out."

if [ "${2:-}" != "--push" ]; then
  echo "Not uploaded. Add --push to upload $image:$version."
  exit 0
fi

# Rebuilding an older release must not move "latest" back, and a beta (v1.1.0-beta.1) never gets it.
newest=$(git tag -l 'v[0-9]*' --sort=-v:refname | grep -v -e - | head -n 1)
set -- -t "$image:$version"
[ "$tag" != "$newest" ] || set -- "$@" -t "$image:latest"
build --platform linux/amd64,linux/arm64 "$@" --push
echo "Uploaded: $*"
