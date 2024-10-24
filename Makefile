.PHONY: dev build preview test lint clean docker

dev:
	npm run dev

build:
	npm run build

preview:
	npm run preview

test:
	npm run test

lint:
	npm run lint

clean:
	rm -rf dist node_modules .vite coverage

docker:
	docker build -t webgpu-browser-llm:local .
