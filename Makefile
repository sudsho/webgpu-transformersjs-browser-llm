.PHONY: dev build preview test clean docker

dev:
	npm run dev

build:
	npm run build

preview:
	npm run preview

test:
	npm run test

clean:
	rm -rf dist node_modules .vite coverage

docker:
	docker build -t webgpu-browser-llm:local .
