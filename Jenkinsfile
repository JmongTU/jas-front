/*
 * jas-front CI/CD : push → 린트 · 빌드 · 이미지(nginx) → (main) 배포
 * 준비 : Multibranch Pipeline, docker 연결 (Node · 비밀값 불필요)
 */
pipeline {
    agent any

    // push 감지 (webhook 없으면 2분마다 확인)
    triggers {
        pollSCM('H/2 * * * *')
    }

    options {
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
        timeout(time: 20, unit: 'MINUTES')
    }

    environment {
        // 서버 주소 (jas-back 과 같은 값)
        PUBLIC_HOST    = 'localhost'
        IMAGE_NAME     = 'jas-front'
        CONTAINER_NAME = 'jas-front'
        APP_PORT       = '8073'
        DOCKER_NETWORK = 'jas-net'
        // 백엔드 주소 (빌드 때 JS 에 들어감)
        API_BASE_URL   = "http://${PUBLIC_HOST}:8072"
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                script {
                    env.GIT_SHORT = sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
                    env.IMAGE_TAG = "${env.BUILD_NUMBER}-${env.GIT_SHORT}"
                }
            }
        }

        // 린트 · 빌드는 Dockerfile 안에서
        stage('Lint · Build · Docker Image') {
            steps {
                sh '''
                    docker build \
                        --build-arg VITE_API_BASE_URL="$API_BASE_URL" \
                        -t "$IMAGE_NAME:$IMAGE_TAG" .
                '''
            }
        }

        stage('Deploy') {
            when {
                anyOf {
                    branch 'main'
                    expression { env.GIT_BRANCH == 'origin/main' || env.GIT_BRANCH == 'main' }
                }
            }
            steps {
                sh '''
                    docker network inspect "$DOCKER_NETWORK" > /dev/null 2>&1 || docker network create "$DOCKER_NETWORK"
                    docker rm -f "$CONTAINER_NAME" > /dev/null 2>&1 || true
                    docker run -d --name "$CONTAINER_NAME" \
                        --restart unless-stopped \
                        --network "$DOCKER_NETWORK" \
                        -p "$APP_PORT:8080" \
                        "$IMAGE_NAME:$IMAGE_TAG"
                '''
                // 기동 확인 (최대 30초)
                sh '''
                    for i in $(seq 1 10); do
                        if docker exec "$CONTAINER_NAME" wget -q -O /dev/null http://127.0.0.1:8080/; then
                            echo "jas-front 기동 완료 ($IMAGE_NAME:$IMAGE_TAG)"; exit 0
                        fi
                        sleep 3
                    done
                    docker logs --tail 50 "$CONTAINER_NAME"
                    exit 1
                '''
                // 배포 성공한 이미지만 latest
                sh 'docker tag "$IMAGE_NAME:$IMAGE_TAG" "$IMAGE_NAME:latest"'
            }
        }
    }

    post {
        always {
            sh 'docker image prune -f > /dev/null 2>&1 || true'
        }
    }
}
