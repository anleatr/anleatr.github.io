---
title: 理解Diffusion Model
description: ""
imageFolder: Learning-Diffusion-Model
pubDate: 2026-12-01T16:00+08:00
updatedDate: 2026-12-01T18:42+08:00
---
## DDPM 的 $\epsilon$-prediction 与 Flow Matching 的 $v$-prediction

在扩散模型与流匹配（Flow Matching）中，经常会看到两个用于从当前噪态反推“一步干净样本估计”的公式：

$$
\hat{x}_0 = x_t - \sigma_t v_\theta(x_t, t) \quad \text{与} \quad \hat{z}_0 = \frac{z_t - \sigma_t \epsilon_\theta(z_t, t)}{\alpha_t}
$$

这两个公式**本质上完全等价**——它们是在同一套高斯加噪框架下，由不同的网络预测目标（速度场 $v_\theta$ vs. 噪声 $\epsilon_\theta$）反解出的同一个量：给定当前噪态时，对干净数据的**一步后验期望（MMSE 估计）** $\mathbb{E}[x_0 \mid x_t]$。

### 1. 统一的前向加噪方程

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
### 3. 推广

根据上述分析，我们发现，其实DDPM也可以预测速度，flow matching也可以预测噪声，代到公式里面都可以算出$\hat x_0$ , 事实上，已经有人这么做过了:
- **DDPM 后来真的转向预测速度了**：比如 Salimans & Ho (2022) 提出的 DDPM $v-prediction$ ，已被广泛用在 SD 2.1、SVD
- Flow Matching 理论上也能预测 $\epsilon$ （SD3 论文就专门做过三者的消融对比）