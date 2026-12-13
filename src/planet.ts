import bands from './assets/sky/cloud-bands.webp';

const clouds = new Image();
clouds.src = bands.src;
const turn = 2 * Math.PI;

// Orthographic projection onto a sphere with its equator aligned to the rings.
// Rotation changes only longitude, so compute the texture coordinates once.
function project(size: number) {
	const { width, height } = clouds;
	const strip = document.createElement('canvas');
	strip.width = width * 2;
	strip.height = height;
	const ctx = strip.getContext('2d')!;
	ctx.drawImage(clouds, 0, 0);
	ctx.drawImage(clouds, width, 0);
	const pixels = new Uint32Array(ctx.getImageData(0, 0, strip.width, height).data.buffer);
	const uv = new Uint32Array(size * size);
	const tilt = 21 * turn / 360;
	const elevation = 8 * turn / 360;
	for (let i = 0; i < uv.length; i++) {
		const x = (i % size + 0.5) * 2 / size - 1;
		const y = (Math.floor(i / size) + 0.5) * 2 / size - 1;
		const depth = 1 - x * x - y * y;
		if (depth <= 0) continue;
		const z = Math.sqrt(depth);
		const east = x * Math.cos(tilt) - y * Math.sin(tilt);
		const south = x * Math.sin(tilt) + y * Math.cos(tilt);
		const latitude = Math.asin(south * Math.cos(elevation) - z * Math.sin(elevation));
		const longitude = Math.atan2(east, z * Math.cos(elevation) + south * Math.sin(elevation));
		uv[i] = Math.floor((0.5 + latitude / Math.PI) * height) * strip.width
			+ Math.floor((0.5 + longitude / turn) * width);
	}
	return { pixels, uv, width };
}

let surface: ReturnType<typeof project>;

export async function spinPlanet(sky: HTMLElement, canvas: HTMLCanvasElement, toNight: boolean) {
	sky.style.setProperty('--night', toNight ? '0' : '1');
	await clouds.decode();
	surface ??= project(canvas.width);
	const { pixels, uv, width } = surface;
	const ctx = canvas.getContext('2d')!;
	const frame = ctx.createImageData(canvas.width, canvas.height);
	const output = new Uint32Array(frame.data.buffer);
	return new Promise<void>((resolve) => {
		let start: number;
		function draw(now: number) {
			start ??= now;
			const t = Math.min((now - start) / 880, 1);
			if (!canvas.isConnected) return resolve();
			// One revolution and the full change in sky brightness share the same phase.
			const phase = t * t * (3 - 2 * t);
			const night = toNight ? phase : 1 - phase;
			sky.style.setProperty('--night', String(night));
			const offset = Math.round((1 - night) * width);
			for (let i = 0; i < uv.length; i++) output[i] = pixels[uv[i] + offset];
			ctx.putImageData(frame, 0, 0);
			canvas.style.opacity = String(Math.min(0.85, t * 6, (1 - t) * 6));
			if (t === 1) resolve();
			else requestAnimationFrame(draw);
		}
		requestAnimationFrame(draw);
	});
}
