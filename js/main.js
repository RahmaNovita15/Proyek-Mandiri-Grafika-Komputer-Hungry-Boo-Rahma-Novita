import * as THREE from 'https://unpkg.com/three@0.165.0/build/three.module.js';
import { GLTFLoader } from 'https://unpkg.com/three@0.165.0/examples/jsm/loaders/GLTFLoader.js';

// ==========================================
// 01. ENGINE & GAMEPLAY VARIABLES
// ==========================================
let scene, camera, renderer;
let boo = null;
let objectsFalling = []; 
let foodTemplates = [];
let bombTemplate = null; 
let particles = []; 

// Game State Manager
let score = 0;
let lastScore = 0; 
let baseScale = 2.5;      // Skala besar Boo
let targetScale = 2.5;    
let isDraggingBoo = false; 
let isGameStarted = false; 
let isPaused = false;
let spawnInterval = null;
let difficultyInterval = null; 

// Mekanik Progresi Kesulitan
let baseFallSpeed = 0.08; 
let currentFallSpeed = 0.08;
let currentSpawnRate = 1100; 

const foodNames = ['donut', 'milk', 'apple', 'watermelon', 'pizza'];
const keys = {};
const mouse = new THREE.Vector2();
const raycaster = new THREE.Raycaster();

// Dom Elements Selection
const startScreen = document.getElementById("start-screen");
const startButton = document.getElementById("start-button");
const loadingScreen = document.getElementById("loading-screen");
const progressBar = document.getElementById("progress-bar");
const uiWrapper = document.getElementById("gameplay-ui-wrapper"); 
const pauseButton = document.getElementById("pause-button");
const pauseOverlay = document.getElementById("pause-overlay");
const gameOverOverlay = document.getElementById("game-over-overlay");
const finalScoreText = document.getElementById("final-score-text");
const scoreText = document.getElementById("score");
const lastScoreText = document.getElementById("last-score");

// ==========================================
// 02. ENGINE CORE INITIALIZER
// ==========================================
function init() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xbbf2f6); 

    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 4, 8); 
    camera.lookAt(0, 4, 0);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    document.body.appendChild(renderer.domElement);

    setupLighting();
    setupEnvironment();
    loadModels();
    setupInteractions();
    
    if (startButton) {
        startButton.addEventListener('click', triggerLoading);
    }

    animate();
}

function setupLighting() {
    scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight.position.set(5, 10, 7);
    scene.add(dirLight);
}

function setupEnvironment() {
    const floorGeo = new THREE.PlaneGeometry(12, 1);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x297abe, roughness: 0.4 }); 
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, 0.1, 0); 
    scene.add(floor);
}

// ==========================================
// 03. MODEL ASSETS LOADING MANAGER
// ==========================================
function loadModels() {
    const loader = new GLTFLoader();

    // 1. Load Boo Character
    loader.load('./models/boo.glb', 
        (gltf) => {
            boo = gltf.scene;
            boo.scale.set(baseScale, baseScale, baseScale); 
            boo.position.set(0, 0.5, 0);  
            scene.add(boo);
            boo.visible = false; 
        },
        undefined,
        (error) => {
            console.warn("Gagal memuat boo.glb, memakai fallback kubus.");
            boo = new THREE.Group();
            const bodyGeo = new THREE.BoxGeometry(1, 1.2, 1);
            const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
            const body = new THREE.Mesh(bodyGeo, bodyMat);
            body.position.y = 0.6;
            boo.add(body);
            boo.scale.set(baseScale, baseScale, baseScale);
            boo.position.set(0, 0.5, 0);
            scene.add(boo);
            boo.visible = false;
        }
    );

    // 2. Load Bomb Template
    loader.load('./models/bomb.glb', 
        (gltf) => {
            bombTemplate = gltf.scene;
            const box = new THREE.Box3().setFromObject(bombTemplate);
            const size = new THREE.Vector3();
            box.getSize(size);
            const maxDim = Math.max(size.x, size.y, size.z);
            
            const scaleFactor = 0.8 / maxDim;
            bombTemplate.scale.set(scaleFactor, scaleFactor, scaleFactor);
            bombTemplate.name = "bomb";
        }, 
        undefined, 
        () => {
            bombTemplate = new THREE.Group();
            const bodyGeo = new THREE.SphereGeometry(0.35, 32, 32);
            const bodyMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.5 }); 
            const body = new THREE.Mesh(bodyGeo, bodyMat);
            bombTemplate.add(body);
            bombTemplate.name = "bomb";
        }
    );

    // 3. Load Food Templates
    foodNames.forEach((name) => {
        loader.load(`./models/${name}.glb`, 
            (gltf) => {
                const mesh = gltf.scene;
                const box = new THREE.Box3().setFromObject(mesh);
                const size = new THREE.Vector3();
                box.getSize(size);
                const maxDim = Math.max(size.x, size.y, size.z);
                
                const scaleFactor = 0.7 / maxDim;
                mesh.scale.set(scaleFactor, scaleFactor, scaleFactor);
                mesh.name = "food";
                foodTemplates.push(mesh);
            }, 
            undefined, 
            () => {
                const fallbackGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
                const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xef9fbd });
                const fallbackMesh = new THREE.Mesh(fallbackGeo, fallbackMat);
                fallbackMesh.name = "food";
                foodTemplates.push(fallbackMesh);
            }
        );
    });
}

// ==========================================
// 04. GAME FLOW & STATE ENGINE CONTROL
// ==========================================
function triggerLoading() {
    if (!startScreen) return;
    startScreen.style.opacity = '0';
    
    setTimeout(() => {
        startScreen.style.display = 'none';
        if (loadingScreen) loadingScreen.style.opacity = '1';

        let progress = 0;
        if (progressBar) progressBar.style.width = '0%';
        
        const interval = setInterval(() => {
            progress += 5;
            if (progress > 100) progress = 100;
            if (progressBar) progressBar.style.width = progress + '%';
            
            if (progress >= 100) {
                clearInterval(interval);
                setTimeout(() => {
                    if (loadingScreen) loadingScreen.style.opacity = '0';
                    setTimeout(() => {
                        if (loadingScreen) loadingScreen.style.display = 'none';
                        startGame();
                    }, 400);
                }, 400);
            }
        }, 50);
    }, 400);
}

function startGame() {
    if (gameOverOverlay) gameOverOverlay.style.display = 'none';
    if (uiWrapper) uiWrapper.style.display = 'block'; 
    if (boo) {
        boo.visible = true;
        boo.position.set(0, 0.5, 0);
    }
    if (lastScoreText) lastScoreText.textContent = lastScore; 
    isGameStarted = true;
    isPaused = false;
    initGameLoop();
}

window.togglePause = function() {
    if (!isGameStarted) return;
    
    isPaused = !isPaused;
    if (isPaused) {
        if (pauseButton) pauseButton.textContent = "Resume";
        if (pauseOverlay) pauseOverlay.style.display = "block";
    } else {
        if (pauseButton) pauseButton.textContent = "Pause";
        if (pauseOverlay) pauseOverlay.style.display = "none";
    }
};

function clearAllIntervals() {
    if (spawnInterval) clearInterval(spawnInterval);
    if (difficultyInterval) clearInterval(difficultyInterval);
}

function initGameLoop() {
    clearAllIntervals();
    resetSpawnTimer();

    difficultyInterval = setInterval(() => {
        if (!isGameStarted || isPaused) return;
        currentFallSpeed += 0.002;
        if (currentSpawnRate > 500) {
            currentSpawnRate -= 30;
            resetSpawnTimer(); 
        }
    }, 2000);
}

function resetSpawnTimer() {
    if (spawnInterval) clearInterval(spawnInterval);
    spawnInterval = setInterval(() => {
        if (!isGameStarted || isPaused) return;
        spawnFallingObject();
    }, currentSpawnRate);
}

function spawnFallingObject() {
    let newObj;
    const bombChance = Math.min(0.4, 0.2 + (score * 0.005));

    if (Math.random() > bombChance && foodTemplates.length > 0) {
        const template = foodTemplates[Math.floor(Math.random() * foodTemplates.length)];
        newObj = template.clone();
        newObj.userData = { type: "food" };
    } else if (bombTemplate) {
        newObj = bombTemplate.clone();
        newObj.userData = { type: "bomb" };
    } else {
        const fallbackGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
        const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xef9fbd });
        newObj = new THREE.Mesh(fallbackGeo, fallbackMat);
        newObj.userData = { type: "food" };
    }
    
    newObj.position.set((Math.random() * 7) - 3.5, 8, 0); 
    scene.add(newObj);
    objectsFalling.push(newObj);
}

function endGameSession() {
    isGameStarted = false;
    clearAllIntervals();
    lastScore = score; 
    if (finalScoreText) finalScoreText.textContent = score;
    if (gameOverOverlay) gameOverOverlay.style.display = 'flex'; 
    if (uiWrapper) uiWrapper.style.display = 'none'; 
}

window.exitToMainMenu = function() {
    isGameStarted = false;
    clearAllIntervals();
    
    if (gameOverOverlay) gameOverOverlay.style.display = 'none';
    if (uiWrapper) uiWrapper.style.display = 'none';
    if (pauseOverlay) pauseOverlay.style.display = 'none';
    
    objectsFalling.forEach(obj => scene.remove(obj));
    objectsFalling = [];
    particles.forEach(p => scene.remove(p));
    particles = [];

    if (boo) boo.visible = false;

    lastScore = score; 
    score = 0;
    if (scoreText) scoreText.textContent = score;

    if (startScreen) {
        startScreen.style.opacity = '1';
        startScreen.style.display = 'flex';
    }
    onWindowResize();
};

window.resetGame = function() {
    clearAllIntervals();
    score = 0; 
    isDraggingBoo = false; 
    targetScale = baseScale;
    currentFallSpeed = baseFallSpeed; 
    currentSpawnRate = 1100;
    isPaused = false;
    
    if (pauseButton) pauseButton.textContent = "Pause";
    if (pauseOverlay) pauseOverlay.style.display = "none";
    if (gameOverOverlay) gameOverOverlay.style.display = "none";
    if (uiWrapper) uiWrapper.style.display = 'block'; 
    
    if (scoreText) scoreText.textContent = score;
    if (lastScoreText) lastScoreText.textContent = lastScore; 
    
    objectsFalling.forEach(obj => scene.remove(obj));
    objectsFalling = [];
    particles.forEach(p => scene.remove(p));
    particles = [];
    
    if (boo) {
        boo.position.set(0, 0.5, 0);
        boo.scale.set(baseScale, baseScale, baseScale);
        boo.rotation.set(0, 0, 0);
        boo.visible = true;
    }
    isGameStarted = true;
    initGameLoop();
};

// ==========================================
// 05. SPARK KINETIC PARTICLES SYSTEM
// ==========================================
function createEatEffect(position, type) {
    const particleCount = type === "food" ? 10 : 20; 
    const particleGeo = new THREE.TetrahedronGeometry(type === "food" ? 0.08 : 0.12, 0);
    
    for (let i = 0; i < particleCount; i++) {
        let colorMaterial;
        if (type === "food") {
            const colors = [0xef9fbd, 0xfdefeb, 0xffeb3b, 0xffa726]; 
            colorMaterial = new THREE.MeshStandardMaterial({
                color: colors[Math.floor(Math.random() * colors.length)]
            });
        } else {
            const colors = [0x297abe, 0xef9fbd, 0x333333, 0xff5722]; 
            colorMaterial = new THREE.MeshStandardMaterial({
                color: colors[Math.floor(Math.random() * colors.length)]
            });
        }

        const particle = new THREE.Mesh(particleGeo, colorMaterial);
        particle.position.copy(position);

        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 0.1 + 0.03;
        
        particle.userData = {
            velocity: new THREE.Vector3(
                Math.cos(angle) * speed,
                (Math.random() * 0.1) + 0.03, 
                (Math.random() - 0.5) * speed
            ),
            gravity: type === "food" ? 0.003 : 0.005, 
            life: 1.0, 
            decay: Math.random() * 0.04 + 0.03 
        };

        scene.add(particle);
        particles.push(particle);
    }
}

// ==========================================
// 06. USER INTERACTION HANDLERS (SUPPORT PC & MOBILE)
// ==========================================
function setupInteractions() {
    // Event untuk PC (Mouse)
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    
    // Event untuk HP (Touch)
    window.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    
    window.addEventListener('keydown', (e) => { 
        keys[e.key] = true; 
        if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
            window.togglePause();
        }
    });
    window.addEventListener('keyup', (e) => { keys[e.key] = false; });
    window.addEventListener('resize', onWindowResize);
}

function getMouse3DTargetX(clientX, clientY) {
    mouse.x = (clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(clientY / window.innerHeight) * 2 + 1;
    const planeZ = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    raycaster.setFromCamera(mouse, camera);
    const targetPoint = new THREE.Vector3();
    raycaster.ray.intersectPlane(planeZ, targetPoint);
    return targetPoint.x;
}

// --- Handler untuk MOUSE (PC) ---
function onMouseMove(event) {
    if (!isGameStarted || isPaused || !boo) return;

    if (isDraggingBoo) {
        const targetX = getMouse3DTargetX(event.clientX, event.clientY);
        boo.position.x = Math.max(-4.0, Math.min(4.0, targetX)); 
        return;
    }
    
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObject(boo, true);
    boo.rotation.z = intersects.length > 0 ? 0.1 : 0; 
}

function onMouseDown(event) {
    if (!isGameStarted || isPaused || !boo || event.target.tagName === 'BUTTON') return;

    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    const intersects = raycaster.intersectObjects(objectsFalling, true);
    if (intersects.length > 0) {
        let clickedObj = intersects[0].object;
        while (clickedObj.parent && clickedObj.parent !== scene) {
            clickedObj = clickedObj.parent;
        }
        boo.position.x = clickedObj.position.x; 
        return; 
    }

    const booIntersects = raycaster.intersectObject(boo, true);
    if (booIntersects.length > 0) {
        isDraggingBoo = true;
    }
}

function onMouseUp() {
    isDraggingBoo = false;
}

// --- Handler untuk TOUCH (HP/Mobile) ---
function onTouchStart(event) {
    if (!isGameStarted || isPaused || !boo || event.target.tagName === 'BUTTON') return;
    
    const touch = event.touches[0];
    mouse.x = (touch.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(touch.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    const intersects = raycaster.intersectObjects(objectsFalling, true);
    if (intersects.length > 0) {
        let clickedObj = intersects[0].object;
        while (clickedObj.parent && clickedObj.parent !== scene) {
            clickedObj = clickedObj.parent;
        }
        boo.position.x = clickedObj.position.x; 
        return; 
    }

    const booIntersects = raycaster.intersectObject(boo, true);
    if (booIntersects.length > 0) {
        isDraggingBoo = true;
        event.preventDefault(); 
    }
}

function onTouchMove(event) {
    if (!isGameStarted || isPaused || !boo || !isDraggingBoo) return;
    
    event.preventDefault(); 
    const touch = event.touches[0];
    const targetX = getMouse3DTargetX(touch.clientX, touch.clientY);
    boo.position.x = Math.max(-4.0, Math.min(4.0, targetX)); 
}

function onTouchEnd() {
    isDraggingBoo = false;
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// ==========================================
// 07. GLOBAL RENDER ENGINE LOOP (ANIMATE)
// ==========================================
function animate() {
    requestAnimationFrame(animate);
    
    if (!isGameStarted || isPaused) {
        renderer.render(scene, camera);
        return;
    }

    // Update Animasi Partikel Efek Makan
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.position.add(p.userData.velocity);
        p.userData.velocity.y -= p.userData.gravity;
        p.rotation.x += 0.05;
        p.userData.life -= p.userData.decay;
        p.scale.set(p.userData.life, p.userData.life, p.userData.life);

        if (p.userData.life <= 0) {
            scene.remove(p);
            particles.splice(i, 1);
        }
    }

    // Pergerakan via Keyboard
    if (!isDraggingBoo && boo) {
        if (keys["ArrowLeft"] || keys["a"]) boo.position.x -= 0.15;
        if (keys["ArrowRight"] || keys["d"]) boo.position.x += 0.15;
    }
    if (boo) boo.position.x = Math.max(-4.0, Math.min(4.0, boo.position.x));

    // Efek Animasi Scaling Karakter Boo saat Makan
    if (boo) {
        if (boo.scale.x > targetScale) {
            boo.scale.x -= 0.02; 
            boo.scale.y -= 0.02; 
            boo.scale.z -= 0.02;
        } else if (boo.scale.x < targetScale) {
            boo.scale.x += 0.02; 
            boo.scale.y += 0.02; 
            boo.scale.z += 0.02;
        }
    }

    // Loop Update Posisi Objek & Deteksi Tabrakan
    for (let i = objectsFalling.length - 1; i >= 0; i--) {
        const obj = objectsFalling[i];
        obj.position.y -= currentFallSpeed;   
        obj.rotation.x += 0.02;   

        // Deteksi makan disesuaikan skala 2.5 (radius 1.2)
        if (boo && obj.position.distanceTo(boo.position) < 1.2) {
            if (obj.userData.type === "food") {
                score++;
                targetScale = baseScale * 1.25; 
                createEatEffect(obj.position, "food"); 
                
                if (scoreText) scoreText.textContent = score;
                scene.remove(obj);
                objectsFalling.splice(i, 1);
            } else if (obj.userData.type === "bomb") {
                createEatEffect(obj.position, "bomb"); 
                scene.remove(obj);
                objectsFalling.splice(i, 1);
                endGameSession();
                return;
            }
        } else if (obj.position.y < -1) {
            scene.remove(obj);
            objectsFalling.splice(i, 1);
        }
    }

    renderer.render(scene, camera);
}

init();