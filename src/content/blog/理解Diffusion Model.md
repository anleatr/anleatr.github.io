---
title: 理解Diffusion Model
description: ""
imageFolder: Learning-Diffusion-Model
heroImage: https://img.asera.top/blog/Learning-Diffusion-Model/20261213-d3f48bd5972f43198aeec1438dcaa2dd.webp
pubDate: 2026-12-01T16:00+08:00
updatedDate: 2026-12-05T18:06+08:00
---
## 采样过程(如何从$x_t$采样到$x_{t-1}$)

### 两个基本假设

1. 前向加噪过程是一阶马尔可夫过程，即 $q(x_{t} | x_{t-1}, x_0) = q(x_{t}|q_{x-1})$ ，后面推导会用到
2. 单步步长足够小（$\beta_t \rightarrow 0$ ，即总步数 T 很大）时，真实的反向单步分布 $q(x_{t-1}|x_t)$近似为高斯分布, TODO:  **这个留个坑，后面推一遍**

### 推导过程

因为推导过程太长了， 我们把重点内容高亮，以区分推导中的重要节点

每一次加噪递推公式为: $x_t = \sqrt{1-\beta_t} x_{t-1} + \sqrt{\beta_t} \epsilon$，$\epsilon \sim \mathcal{N}(0, I)$ , $\beta_t \in (0,1)$, 当前步的噪声方差系数，由噪声调度器决定。

令 $\alpha_t = 1 - \beta_t$, 改写为$x_t = \sqrt{\alpha_t} x_{t-1} + \sqrt{1-\alpha_t} \epsilon$

根据高中数学，我们可以根据递推公式推出通用公式 ：
$$x_t = \sqrt{\prod_{i=1}^t \alpha_i} x_0 + \sqrt{1-\prod_{i=1}^t \alpha_i } \epsilon, \epsilon \sim \mathcal{N}(0, I)$$
==🟠令$\bar \alpha_t = \prod_{i=1}^t \alpha_i$, 得到$x_t = \sqrt{\bar \alpha_t} x_0+ \sqrt{1-\bar \alpha_t} \epsilon$, 这就是我们最常见的形式==

记前向每一步的加噪方差为 $\beta_t$，累积信号保留系数为 $\bar{\alpha}_t = \prod_{k=1}^t (1 - \beta_k)$（对应下文中的 $\alpha_t = \sqrt{\bar{\alpha}_t}$，$\sigma_t = \sqrt{1 - \bar{\alpha}_t}$）。前向过程满足：

- **单步加噪分布**：$q(x_t \mid x_{t-1}) = \mathcal{N}\big(x_t;\; \sqrt{1 - \beta_t}\, x_{t-1},\; \beta_t I\big)$
- **任意步加噪分布**：$q(x_t \mid x_0) = \mathcal{N}\big(x_t;\; \sqrt{\bar{\alpha}_t}\, x_0,\; (1 - \bar{\alpha}_t) I\big)$

#### 第 1 步：利用贝叶斯公式求后验分布 $q(x_{t-1} \mid x_t, x_0)$

直接求 $q(x_{t-1} \mid x_t)$ 不可解，因此先引入条件 $x_0$。根据贝叶斯公式以及**基本假设 1（一阶马尔可夫性）**：

$$
q(x_{t-1} \mid x_t, x_0) = \frac{q(x_t \mid x_{t-1}, x_0)\, q(x_{t-1} \mid x_0)}{q(x_t \mid x_0)} = \frac{q(x_t \mid x_{t-1})\, q(x_{t-1} \mid x_0)}{q(x_t \mid x_0)}
$$

由于分子分母都是高斯分布，将高斯密度函数的指数部分展开，只保留与 $x_{t-1}$ 有关的二次项和一次项：

$$
\begin{aligned}
q(x_{t-1} \mid x_t, x_0) &\propto \exp\left( -\frac{1}{2} \left[ \frac{(x_t - \sqrt{1 - \beta_t}\, x_{t-1})^2}{\beta_t} + \frac{(x_{t-1} - \sqrt{\bar{\alpha}_{t-1}}\, x_0)^2}{1 - \bar{\alpha}_{t-1}} - \frac{(x_t - \sqrt{\bar{\alpha}_t}\, x_0)^2}{1 - \bar{\alpha}_t} \right] \right) \\
&\propto \exp\left( -\frac{1}{2} \left[ \underbrace{\left(\frac{1 - \beta_t}{\beta_t} + \frac{1}{1 - \bar{\alpha}_{t-1}}\right)}_{1 / \tilde{\beta}_t} x_{t-1}^2 - 2 \underbrace{\left(\frac{\sqrt{1 - \beta_t}}{\beta_t} x_t + \frac{\sqrt{\bar{\alpha}_{t-1}}}{1 - \bar{\alpha}_{t-1}} x_0\right)}_{\tilde{\mu}_t / \tilde{\beta}_t} x_{t-1} \right] \right)
\end{aligned}
$$

对照高斯分布标准形式 $\mathcal{N}(x_{t-1};\; \tilde{\mu}_t, \tilde{\beta}_t I) \propto \exp\left(-\frac{1}{2}\left[\frac{1}{\tilde{\beta}_t} x_{t-1}^2 - 2\frac{\tilde{\mu}_t}{\tilde{\beta}_t} x_{t-1}\right]\right)$，利用 $(1 - \beta_t)\bar{\alpha}_{t-1} = \bar{\alpha}_t$ 化简即可得到闭式解：

- **后验方差**（只与调度超参数有关的常数）：
  $$
  \frac{1}{\tilde{\beta}_t} = \frac{(1 - \beta_t)(1 - \bar{\alpha}_{t-1}) + \beta_t}{\beta_t (1 - \bar{\alpha}_{t-1})} = \frac{1 - \bar{\alpha}_t}{\beta_t (1 - \bar{\alpha}_{t-1})} \implies \tilde{\beta}_t = \frac{1 - \bar{\alpha}_{t-1}}{1 - \bar{\alpha}_t}\, \beta_t
  $$
- **后验均值**（$x_0$ 与 $x_t$ 的加权平均）：
  $$
  \tilde{\mu}_t(x_t, x_0) = \tilde{\beta}_t \left(\frac{\sqrt{1 - \beta_t}}{\beta_t} x_t + \frac{\sqrt{\bar{\alpha}_{t-1}}}{1 - \bar{\alpha}_{t-1}} x_0\right) = \frac{\sqrt{\bar{\alpha}_{t-1}}\, \beta_t}{1 - \bar{\alpha}_t}\, x_0 + \frac{\sqrt{1 - \beta_t}\,(1 - \bar{\alpha}_{t-1})}{1 - \bar{\alpha}_t}\, x_t
  $$

#### 第 2 步：用 $\hat{x}_0^t$ 替代未知的 $x_0$，完成单步采样

实际推理时我们并不知道真实的 $x_0$。基于**基本假设 2**，我们用单峰高斯分布 $p_\theta(x_{t-1} \mid x_t) = \mathcal{N}\big(\mu_\theta(x_t, t),\; \tilde{\beta}_t I\big)$ 近似真实反向分布，并将网络反解出的一步干净估计 $\hat{x}_0^t = \frac{x_t - \sqrt{1 - \bar{\alpha}_t}\,\epsilon_\theta(x_t, t)}{\sqrt{\bar{\alpha}_t}}$ 代入上面的 $\tilde{\mu}_t(x_t, x_0)$：

$$
\begin{aligned}
\mu_\theta(x_t, t) &= \frac{\sqrt{\bar{\alpha}_{t-1}}\, \beta_t}{1 - \bar{\alpha}_t} \cdot \frac{x_t - \sqrt{1 - \bar{\alpha}_t}\,\epsilon_\theta(x_t, t)}{\sqrt{\bar{\alpha}_t}} + \frac{\sqrt{1 - \beta_t}\,(1 - \bar{\alpha}_{t-1})}{1 - \bar{\alpha}_t}\, x_t \\
&= \frac{1}{\sqrt{1 - \beta_t}} \left( x_t - \frac{\beta_t}{\sqrt{1 - \bar{\alpha}_t}}\, \epsilon_\theta(x_t, t) \right)
\end{aligned}
$$

*(注：化简中用到了 $\frac{\sqrt{\bar{\alpha}_{t-1}}}{\sqrt{\bar{\alpha}_t}} = \frac{1}{\sqrt{1 - \beta_t}}$ 以及 $\beta_t + (1 - \beta_t)(1 - \bar{\alpha}_{t-1}) = 1 - \bar{\alpha}_t$。)*

最后通过高斯重参数化从 $\mathcal{N}\big(\mu_\theta(x_t, t),\; \tilde{\beta}_t I\big)$ 中采样，即得到 **DDPM 从 $x_t$ 到 $x_{t-1}$ 的采样公式**：

$$
x_{t-1} = \mu_\theta(x_t, t) + \sqrt{\tilde{\beta}_t}\, z, \qquad z \sim \mathcal{N}(0, I)
$$

*(最后一步 $t = 1 \to 0$ 时不加随机噪声，直接取 $z = 0$。)*

#### 第 3 步：改写为统一形式，对接 DDIM 与 Flow Matching

将 $x_t = \sqrt{\bar{\alpha}_t}\,\hat{x}_0^t + \sqrt{1 - \bar{\alpha}_t}\,\epsilon_\theta$ 代回上式并记 $\alpha_t = \sqrt{\bar{\alpha}_t},\; \sigma_t = \sqrt{1 - \bar{\alpha}_t}$，可恒等变形为：

$$
x_{t-1} = \underbrace{\alpha_{t-1}\,\hat{x}_0^t}_{\text{干净成分}} + \underbrace{\sqrt{\sigma_{t-1}^2 - \tilde{\beta}_t}\,\epsilon_\theta(x_t, t)}_{\text{保留的旧噪声}} + \underbrace{\sqrt{\tilde{\beta}_t}\, z}_{\text{新采样的随机噪声}}
$$

其中后两项总方差满足 $(\sigma_{t-1}^2 - \tilde{\beta}_t) + \tilde{\beta}_t = \sigma_{t-1}^2$（总噪声量确实按计划减小，只是 DDPM 每步会注入一小部分新随机噪声 $z$）。基于这一统一形式，三种方法的单步采样可以一眼贯通：

- **DDPM**：保留随机项 $\sqrt{\tilde{\beta}_t}\, z$，走带随机抖动的反向 SDE 弧线；
- **DDIM**：抛弃马尔可夫假设，直接令方差项 $\tilde{\beta}_t = 0$，得到确定性更新 $x_{t-1} = \alpha_{t-1}\,\hat{x}_0^t + \sigma_{t-1}\,\epsilon_\theta(x_t, t)$（等价于 Probability Flow ODE 的欧拉步，支持跳步加速与确定性反演）；
- **Flow Matching**：直接从连续概率流 ODE 出发，将确定性 DDIM 中的 schedule 换成直线插值 $\alpha_s = 1 - s,\; \sigma_s = s$，并代入 $\hat{x}_0^t = x_t - t v_\theta$ 与 $\hat{\epsilon} = x_t + (1 - t)v_\theta$，即可化简为标准欧拉积分步 $x_{t - \Delta t} = x_t - \Delta t \cdot v_\theta(x_t, t)$。


## DDPM 的 $\epsilon$-prediction 与 Flow Matching 的 $v$-prediction

在扩散模型与流匹配（Flow Matching）中，经常会看到两个用于从当前噪态反推“一步干净样本估计”的公式：

$$
\hat{x}_0 = x_t - \sigma_t v_\theta(x_t, t) \quad \text{与} \quad \hat{z}_0 = \frac{z_t - \sigma_t \epsilon_\theta(z_t, t)}{\alpha_t}
$$

这两个公式**本质上完全等价**——它们是在同一套高斯加噪框架下，由不同的网络预测目标（速度场 $v_\theta$ vs. 噪声 $\epsilon_\theta$）反解出的同一个量：给定当前噪态时，对干净数据的**一步后验期望（MMSE 估计）** $\mathbb{E}[x_0 \mid x_t]$。

### 统一的前向加噪方程

无论是 DDPM 还是 Flow Matching（Rectified Flow），加噪过程（潜空间中常记作 $z$，一般记作 $x$）都可以统一写作干净数据与高斯噪声的线性组合：

$$
x_t = \alpha_t x_0 + \sigma_t \epsilon, \quad \epsilon \sim \mathcal{N}(0, I)
$$

两者的区别仅在于系数 schedule $(\alpha_t, \sigma_t)$ 的选择不同：

- **DDPM（方差保持 VP）**：$\alpha_t = \sqrt{\bar{\alpha}_t}$，$\sigma_t = \sqrt{1 - \bar{\alpha}_t}$（满足 $\alpha_t^2 + \sigma_t^2 = 1$）。
- **Flow Matching（线性插值）**：$\alpha_t = 1 - \sigma_t$（常直接取 $\sigma_t = t \in [0, 1]$，即 $x_t = (1 - \sigma_t) x_0 + \sigma_t \epsilon$）。

### 2. 两个公式的推导

#### （1）DDPM 的 $\epsilon$-prediction

网络直接预测加进去的噪声 $\epsilon_\theta(z_t, t) \approx \mathbb{E}[\epsilon \mid z_t]$。将前向加噪方程 $z_t = \alpha_t z_0 + \sigma_t \epsilon$ 移项反解 $z_0$，即得：

$$
\hat{z}_0 = \frac{z_t - \sigma_t \epsilon_\theta(z_t, t)}{\alpha_t}
$$

#### （2）Flow Matching 的速度场 $v$-prediction

在直线插值路径 $x_t = (1 - \sigma_t) x_0 + \sigma_t \epsilon$ 上，对 $\sigma_t$ 求导可得真实速度场 $v = \epsilon - x_0$，网络学习预测条件期望速度 $v_\theta(x_t, t) \approx \mathbb{E}[\epsilon - x_0 \mid x_t]$。

将 $\epsilon = x_0 + v$ 代回加噪方程：

$$
x_t = (1 - \sigma_t) x_0 + \sigma_t (x_0 + v) = x_0 + \sigma_t v
$$

移项反解 $x_0$，立得：

$$
\hat{x}_0 = x_t - \sigma_t v_\theta(x_t, t)
$$
### 推广

根据上述分析，我们发现，其实DDPM也可以预测速度，flow matching也可以预测噪声，代到公式里面都可以算出$\hat x_0$ , 事实上，已经有人这么做过了:
- **DDPM 后来真的转向预测速度了**：比如 Salimans & Ho (2022) 提出的 DDPM $v-prediction$ ，已被广泛用在 SD 2.1、SVD
- Flow Matching 理论上也能预测 $\epsilon$ （SD3 论文就专门做过三者的消融对比）

## 基础模型

学了这么久的扩散模型，那么，其中的基础模型有哪些呢？比如目标检测模型有YOLO，RTMDetect，grouding DINO等一系列模型，我们来统计一下扩散模型中的基础模型。

<div class="asera-timeline" role="region" aria-label="时间轴" tabindex="0"><ol><li><div class="at-card"><strong>Video Diffusion Model</strong><span></span></div><span class="at-date">22.04</span></li><li><div class="at-card"><strong>LDM</strong><span></span></div><span class="at-date">23.04</span></li><li><div class="at-card"><strong>SVD</strong><span></span></div><span class="at-date">23.11</span></li><li><div class="at-card"><strong>Sora</strong><span></span></div><span class="at-date">24.02</span></li><li><div class="at-card"><strong>OpenSora</strong><span></span></div><span class="at-date">24.03</span></li><li><div class="at-card"><strong>CogVideoX</strong><span></span></div><span class="at-date">24.08</span></li><li><div class="at-card"><strong>Wan2.1/2.2</strong><span></span></div><span class="at-date">25.02/07</span></li><li><div class="at-card"><strong>LTX-2</strong><span></span></div><span class="at-date">26</span></li></ol></div>

