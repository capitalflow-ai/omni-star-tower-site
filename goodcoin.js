/* global ethers */
(async () => {
  const SEPOLIA_ID = 11155111;
  const UNITS = 10;
  const REFRESH_MS = 15 * 60 * 1000;
  const ABI = [
    "function currentPrice() view returns (uint256)",
    "function totalSold() view returns (uint256)",
    "function inventory() view returns (uint256)",
    "function saleOpen() view returns (bool)",
    "function quote(uint256) view returns (uint256)",
    "function buy(uint256) payable",
  ];
  const set = (name, text) => {
    document.querySelectorAll(`[data-gc="${name}"]`).forEach((node) => {
      node.textContent = text;
    });
  };
  const form = document.getElementById("gc-buy");
  const amountInput = document.getElementById("gc-amount");
  const buyButton = document.getElementById("gc-buy-button");

  let config;
  try {
    config = await (await fetch("goodcoin-config.json", { cache: "no-store" })).json();
  } catch (error) {
    console.error("GoodCoin configuration could not be loaded", error);
    set("status", "Temporarily unavailable");
    return;
  }
  // The testnet has no dollars, so the model's USD price maps to test ETH at a fixed rate.
  const weiPerUsd = ethers.parseEther(config.testEthPerUsd);
  const showPrice = (wei) => {
    const usd = Number((wei * 10000n) / weiPerUsd) / 10000;
    set("price", `$${usd.toFixed(2)} model · ${ethers.formatEther(wei)} test ETH`);
  };
  if (!ethers.isAddress(config.saleAddress)) {
    set("price-label", "Testnet starting price (not open yet)");
    showPrice((weiPerUsd * ethers.parseUnits(config.startingPriceUsd, 4)) / 10000n);
    set("updated", "Live updates every 15 minutes begin when the testnet sale is deployed.");
    set("status", "Awaiting testnet deployment");
    set("message", "The testnet sale contract has not been deployed yet, so buying is not open.");
    return;
  }

  const reader = new ethers.JsonRpcProvider(config.rpcUrl, SEPOLIA_ID, { staticNetwork: true });
  const sale = new ethers.Contract(config.saleAddress, ABI, reader);
  set("contract", config.saleAddress);

  function parseAmount() {
    try {
      const amount = ethers.parseUnits(amountInput.value.trim(), UNITS);
      return amount > 0n ? amount : null;
    } catch {
      return null;
    }
  }

  async function showQuote() {
    if (!form) return;
    const amount = parseAmount();
    if (amount === null) {
      set("cost", "Enter an amount");
      return;
    }
    try {
      set("cost", `${ethers.formatEther(await sale.quote(amount))} test ETH`);
    } catch (error) {
      console.error("GoodCoin quote failed", error);
      set("cost", "Quote unavailable");
    }
  }

  async function refresh() {
    try {
      const [price, sold, inventory, open] = await Promise.all([
        sale.currentPrice(),
        sale.totalSold(),
        sale.inventory(),
        sale.saleOpen(),
      ]);
      const buyable = open && inventory > 0n;
      set("price-label", "Live testnet price per GC");
      showPrice(price);
      set("updated", `Updated ${new Date().toLocaleTimeString()} · refreshes every 15 minutes`);
      set("sold", `${ethers.formatUnits(sold, UNITS)} GC`);
      set("inventory", `${ethers.formatUnits(inventory, UNITS)} GC`);
      set("status", buyable ? "Testnet sale open" : "Testnet sale closed");
      if (buyButton) buyButton.disabled = !buyable;
      await showQuote();
    } catch (error) {
      console.error("GoodCoin sale could not be read", error);
      set("price", "Unavailable");
      set("status", "Temporarily unavailable");
      if (buyButton) buyButton.disabled = true;
    }
  }

  if (form) {
    amountInput.addEventListener("input", showQuote);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const amount = parseAmount();
      if (amount === null) {
        set("message", "Enter the number of GC you want.");
        return;
      }
      if (!window.ethereum) {
        set("message", "Install an Ethereum wallet such as MetaMask to buy on testnet.");
        return;
      }
      buyButton.disabled = true;
      try {
        await window.ethereum.request({ method: "eth_requestAccounts" });
        await window.ethereum.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: ethers.toQuantity(SEPOLIA_ID) }],
        });
        const wallet = new ethers.BrowserProvider(window.ethereum);
        if ((await wallet.getNetwork()).chainId !== BigInt(SEPOLIA_ID)) {
          throw new Error("Switch your wallet to Sepolia.");
        }
        const cost = await sale.quote(amount);
        // Headroom for purchases that land first; the contract refunds what is not used.
        const maximum = cost + cost / 100n;
        set("message", "Confirm the purchase in your wallet.");
        const transaction = await sale.connect(await wallet.getSigner()).buy(amount, { value: maximum });
        set("message", `Waiting for confirmation: ${transaction.hash}`);
        await transaction.wait();
        set("message", `Purchase confirmed. Transaction: ${transaction.hash}`);
      } catch (error) {
        set("message", error.shortMessage || error.message);
      }
      await refresh();
    });
  }

  await refresh();
  setInterval(refresh, REFRESH_MS);
})();
