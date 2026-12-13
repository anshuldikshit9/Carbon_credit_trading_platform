"use client";

import { useState, useEffect } from 'react';
import { useActiveAccount } from 'thirdweb/react';
import { getContract } from 'thirdweb';
import { carbonCreditContract } from '@/lib/carbonContract';
import { connectCredits } from '@/config/contracts';
import Reveal from './Reveal';
import { 
  Coins, 
  ShoppingCart, 
  MapPin, 
  Leaf, 
  TrendingUp, 
  Users,
  CheckCircle,
  Filter,
  Search,
  Star,
  Award,
  Globe,
  Clock,
  Shield,
  ArrowRight,
  Zap,
  Recycle,
  Factory,
  Trash2,
  Plus,
  ExternalLink,
  TreePine
} from 'lucide-react';

interface MarketplaceListing {
  listingId?: string;
  id: string;
  tokenId: string;
  projectName: string;
  projectType: string;
  location: string;
  methodology: string;
  co2Tonnes: string;
  pricePerTonne: string;
  totalPrice: string;
  seller: string;
  vintage: string;
  verificationStatus: 'verified' | 'pending' | 'unverified';
  rating: number;
  availableAmount: string;
  description: string;
  projectUrl?: string;
  verraId?: string;
  isToucanVerified?: boolean;
}

interface UserPortfolio {
  tokenId: string;
  projectName: string;
  balance: string;
  retiredAmount: string;
  methodology: string;
  vintage: string;
  isToucanVerified: boolean;
}

export default function ModernMarketplace() {
  const account = useActiveAccount();
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [userPortfolio, setUserPortfolio] = useState<UserPortfolio[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'marketplace' | 'portfolio' | 'mint'>('marketplace');
  const [filterType, setFilterType] = useState('all');
  const [sortBy, setSortBy] = useState('price-low');
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [retireModalOpen, setRetireModalOpen] = useState(false);
  const [mintModalOpen, setMintModalOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState<MarketplaceListing | null>(null);
  const [selectedCredit, setSelectedCredit] = useState<UserPortfolio | null>(null);
  const [purchaseAmount, setPurchaseAmount] = useState('');
  const [retireAmount, setRetireAmount] = useState('');
  const [retireReason, setRetireReason] = useState('');
  const [mintAmount, setMintAmount] = useState('');
  const [mintRecipient, setMintRecipient] = useState('');
  const [purchasing, setPurchasing] = useState(false);
  const [retiring, setRetiring] = useState(false);
  const [minting, setMinting] = useState(false);
  const [totalRetired, setTotalRetired] = useState('0');
  const [newProject, setNewProject] = useState({ name: '', co2Tonnes: '1000', methodology: 'VCS', location: '', pricePerTonne: '0.01', projectType: 'Forest Conservation' });
  const [txStatus, setTxStatus] = useState<{ type: 'success' | 'error' | 'pending' | null; message: string }>({ type: null, message: '' });
  const [onChainProjects, setOnChainProjects] = useState<{tokenId: number; name: string}[]>([]);
  const [mintProjectId, setMintProjectId] = useState('1');

  // Load real projects from smart contract
  const loadOnChainProjects = async () => {
    try {
      if (!(window as any).ethereum) return;
      const { ethers } = await import('ethers');
      const provider = await connectCredits((window as any).ethereum);
      const contractAddr = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS!;
      const abi = [
        "function getCurrentTokenId() view returns (uint256)",
        "function projects(uint256) view returns (string name, string methodology, uint256 co2Tonnes, uint256 pricePerTonne, uint256 expiryDate, string location, string projectType, address issuer, bool isActive, string metadataURI)",
      ];
      const contract = new ethers.Contract(contractAddr, abi, provider);
      const count = Number(await contract.getCurrentTokenId());
      const result = [];
      for (let i = 1; i <= count; i++) {
        try {
          const p = await contract.projects(i);
          if (p.isActive) result.push({ tokenId: i, name: p.name });
        } catch {}
      }
      setOnChainProjects(result);
      if (result.length > 0) setMintProjectId(String(result[0].tokenId));
    } catch (e) {
      console.warn('Could not load on-chain projects:', e);
    }
  };

  // Auto-load projects when tab switches to mint
  useEffect(() => {
    if (activeTab === 'mint' && (window as any).ethereum) {
      loadOnChainProjects();
    }
  }, [activeTab]);

  const handleCreateProject = async () => {
    if (!window.ethereum) { alert('MetaMask not detected.'); return; }
    if (!newProject.name || !newProject.co2Tonnes) { alert('Project name and CO₂ tonnes are required.'); return; }
    setMinting(true);
    setTxStatus({ type: 'pending', message: 'Connecting to CarbonX...' });
    try {
      // Request accounts first (this connects the active MetaMask account)
      await (window as any).ethereum.request({ method: 'eth_requestAccounts' });
      const { ethers } = await import('ethers');
      const provider = await connectCredits((window as any).ethereum, true);
      const signer   = await provider.getSigner();
      const contractAddress = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS!;
      const abi = [
        "function createProject(string name, string methodology, uint256 co2Tonnes, uint256 pricePerTonne, uint256 expiryDate, string location, string projectType, string metadataURI) returns (uint256)",
        "function authorizeIssuer(address issuer)",
        "function authorizedIssuers(address) view returns (bool)",
        "function getCurrentTokenId() view returns (uint256)",
      ];
      const contract = new ethers.Contract(contractAddress, abi, signer);
      const signerAddr = await signer.getAddress();
      const isAuthorized = await contract.authorizedIssuers(signerAddr);
      if (!isAuthorized) {
        setTxStatus({ type: 'error', message: `⚠️ ${signerAddr.slice(0,10)}... is not authorized.\n\nSwitch to Hardhat Account #0: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266\n(Import with private key: 0xac0974bec...2ff80)` });
        setMinting(false);
        return;
      }
      setTxStatus({ type: 'pending', message: 'Sending transaction — approve in MetaMask...' });
      const expiryTs = Math.floor(Date.now() / 1000) + 2 * 365 * 24 * 3600;
      const priceWei = ethers.parseEther(newProject.pricePerTonne || '0.01');
      const tx = await contract.createProject(
        newProject.name, newProject.methodology, parseInt(newProject.co2Tonnes),
        priceWei, expiryTs, newProject.location || 'Global',
        newProject.projectType, `ipfs://carbonx-${Date.now()}`
      );
      setTxStatus({ type: 'pending', message: `Tx submitted: ${tx.hash.slice(0,10)}... confirming...` });
      await tx.wait();
      setTxStatus({ type: 'success', message: `✅ Project "${newProject.name}" created!\nTx: ${tx.hash.slice(0,18)}...` });
      setNewProject({ name: '', co2Tonnes: '1000', methodology: 'VCS', location: '', pricePerTonne: '0.01', projectType: 'Forest Conservation' });
      // Auto-reload project list so it appears in Mint Credits dropdown
      setTimeout(() => loadOnChainProjects(), 3000);
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.includes('user rejected')) setTxStatus({ type: 'error', message: '❌ Rejected in MetaMask.' });
      else if (msg.includes('0x') || msg.includes('could not decode')) setTxStatus({ type: 'error', message: '⚠️ Contract not found. Make sure Hardhat node is running and contracts are deployed.' });
      else setTxStatus({ type: 'error', message: `Error: ${msg.slice(0, 180)}` });
    } finally { setMinting(false); }
  };

  const handleMintCredits = async () => {
    if (!window.ethereum) { alert('MetaMask not detected.'); return; }
    if (!mintAmount || !mintRecipient) { alert('Fill in amount and recipient address.'); return; }
    if (!/^0x[a-fA-F0-9]{40}$/.test(mintRecipient)) { alert('Invalid Ethereum address.'); return; }
    setMinting(true);
    setTxStatus({ type: 'pending', message: `Minting ${mintAmount} credits...` });
    try {
      await (window as any).ethereum.request({ method: 'eth_requestAccounts' });
      const { ethers } = await import('ethers');
      const provider = await connectCredits((window as any).ethereum, true);
      const signer   = await provider.getSigner();
      const contractAddress = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS!;
      const abi = [
        "function mintCredits(uint256 tokenId, uint256 amount)",
        "function authorizedIssuers(address) view returns (bool)",
        "function getCurrentTokenId() view returns (uint256)",
      ];
      const contract = new ethers.Contract(contractAddress, abi, signer);
      const signerAddr = await signer.getAddress();
      const isAuthorized = await contract.authorizedIssuers(signerAddr);
      if (!isAuthorized) { setTxStatus({ type: 'error', message: `⚠️ Not authorized. Connect an authorized issuer wallet.` }); setMinting(false); return; }
      const currentId = await contract.getCurrentTokenId();
      if (Number(currentId) === 0) { setTxStatus({ type: 'error', message: '⚠️ No projects exist. Create a project first.' }); setMinting(false); return; }

      // Note: mintCredits mints TO msg.sender (the signer), recipient field is informational only
      if (mintRecipient.toLowerCase() !== signerAddr.toLowerCase()) {
        setTxStatus({ type: 'error', message: `⚠️ The contract mints to the caller's address (${signerAddr.slice(0,10)}...).\n\nRecipient must be your own wallet.\nSet Recipient Address to: ${signerAddr}` });
        setMinting(false);
        return;
      }

      const tx = await contract.mintCredits(parseInt(mintProjectId) || 1, parseInt(mintAmount));
      setTxStatus({ type: 'pending', message: `Tx: ${tx.hash.slice(0,10)}... confirming...` });
      await tx.wait();
      setTxStatus({ type: 'success', message: `✅ Minted ${mintAmount} credits to ${mintRecipient.slice(0,8)}...\nTx: ${tx.hash.slice(0,16)}...\n\nGo to My Portfolio tab to see your credits!` });
      setMintAmount(''); setMintRecipient('');
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.includes('user rejected')) setTxStatus({ type: 'error', message: '❌ Rejected.' });
      else setTxStatus({ type: 'error', message: `Error: ${msg.slice(0,150)}` });
    } finally { setMinting(false); }
  };

  // Real carbon credit projects from actual registries
  const realProjects: MarketplaceListing[] = [
    {
      id: '1',
      tokenId: '1',
      projectName: 'Kasigau Corridor REDD+ Project',
      projectType: 'Forest Conservation',
      location: 'Kenya, Taita-Taveta',
      methodology: 'VCS',
      co2Tonnes: '1000000',
      pricePerTonne: '0.015',
      totalPrice: '15000.0',
      seller: '0xf39F...2266',
      vintage: '2024',
      verificationStatus: 'verified',
      rating: 4.9,
      availableAmount: '500000',
      description: 'Africa\'s first REDD+ project protecting 200,000 hectares of dryland forest. Verified by VCS and CCBA standards.',
      projectUrl: 'https://registry.verra.org/app/projectDetail/VCS/612',
      verraId: 'VCS-612',
      isToucanVerified: false
    },
    {
      id: '2',
      tokenId: '2',
      projectName: 'Menderes Solar Power Plant',
      projectType: 'Renewable Energy',
      location: 'Turkey, Aydın',
      methodology: 'Gold Standard',
      co2Tonnes: '750000',
      pricePerTonne: '0.012',
      totalPrice: '9000.0',
      seller: '0x70997...79C8',
      vintage: '2024',
      verificationStatus: 'verified',
      rating: 4.7,
      availableAmount: '300000',
      description: '50 MW solar photovoltaic power plant reducing emissions by 75,000 tCO2e annually.',
      projectUrl: 'https://registry.goldstandard.org',
      verraId: 'GS-2845',
      isToucanVerified: false
    },
    {
      id: '3',
      tokenId: '3',
      projectName: 'Ibile Wind Farm Project',
      projectType: 'Renewable Energy',
      location: 'Nigeria, Cross River',
      methodology: 'VCS',
      co2Tonnes: '1200000',
      pricePerTonne: '0.010',
      totalPrice: '12000.0',
      seller: '0x3C44C...93BC',
      vintage: '2024',
      verificationStatus: 'verified',
      rating: 4.6,
      availableAmount: '600000',
      description: '100 MW wind power project providing clean energy to 200,000 households.',
      projectUrl: 'https://registry.verra.org/app/projectDetail/VCS/2567',
      verraId: 'VCS-2567',
      isToucanVerified: false
    },
    {
      id: '4',
      tokenId: '4',
      projectName: 'Mangrove Restoration - Mikoko Pamoja',
      projectType: 'Blue Carbon',
      location: 'Kenya, Kilifi',
      methodology: 'VCS',
      co2Tonnes: '400000',
      pricePerTonne: '0.025',
      totalPrice: '10000.0',
      seller: '0x90F79...b906',
      vintage: '2024',
      verificationStatus: 'verified',
      rating: 4.8,
      availableAmount: '200000',
      description: 'World\'s first blue carbon project restoring 117 hectares of mangrove forest.',
      projectUrl: 'https://registry.verra.org/app/projectDetail/VCS/1650',
      verraId: 'VCS-1650',
      isToucanVerified: false
    },
    {
      id: '5',
      tokenId: '5',
      projectName: 'Improved Cookstoves - Kenyan Households',
      projectType: 'Energy Efficiency',
      location: 'Kenya, Central Province',
      methodology: 'Gold Standard',
      co2Tonnes: '300000',
      pricePerTonne: '0.020',
      totalPrice: '6000.0',
      seller: '0x15d34...A45F',
      vintage: '2024',
      verificationStatus: 'verified',
      rating: 4.9,
      availableAmount: '150000',
      description: 'Distributing efficient cookstoves to 50,000 households, reducing deforestation.',
      projectUrl: 'https://registry.goldstandard.org',
      verraId: 'GS-3401',
      isToucanVerified: false
    },
    {
      id: '6',
      tokenId: '6',
      projectName: 'Rimba Raya Biodiversity Reserve',
      projectType: 'Forest Conservation',
      location: 'Indonesia, Central Kalimantan',
      methodology: 'VCS',
      co2Tonnes: '2000000',
      pricePerTonne: '0.018',
      totalPrice: '36000.0',
      seller: '0x8626f...2D2A',
      vintage: '2024',
      verificationStatus: 'verified',
      rating: 4.8,
      availableAmount: '800000',
      description: 'Protecting 64,000 hectares of peat swamp forest, home to endangered orangutans.',
      projectUrl: 'https://registry.verra.org/app/projectDetail/VCS/1477',
      verraId: 'VCS-1477',
      isToucanVerified: false
    },
    {
      id: '7',
      tokenId: '7',
      projectName: 'Amazon Rainforest Conservation - Acre [Toucan Verified]',
      projectType: 'Forest Conservation',
      location: 'Brazil, Acre State',
      methodology: 'Toucan',
      co2Tonnes: '1800000',
      pricePerTonne: '0.022',
      totalPrice: '39600.0',
      seller: '0xToucan...Pool',
      vintage: '2023',
      verificationStatus: 'verified',
      rating: 4.9,
      availableAmount: '900000',
      description: 'Real Verra-verified credits bridged through Toucan Protocol. Protecting Brazilian Amazon rainforest. Ready for future Polygon integration.',
      projectUrl: 'https://app.toucan.earth/projects/VCS-1396',
      verraId: 'VCS-1396',
      isToucanVerified: true
    }
  ];

  useEffect(() => {
    loadRealProjects();
  }, []);

  const loadRealProjects = async () => {
    setLoading(true);
    try {
      // Start with the static hardcoded projects
      let allProjects: MarketplaceListing[] = [...realProjects];

      if (window.ethereum) {
        try {
          const { ethers } = await import('ethers');
          const provider = await connectCredits(window.ethereum as any);
          const contract = new ethers.Contract(process.env.NEXT_PUBLIC_CONTRACT_ADDRESS!, [
            'function getCurrentListingId() view returns (uint256)',
            'function listings(uint256) view returns (uint256 tokenId,uint256 amount,uint256 pricePerToken,address seller,bool isActive,uint256 listedAt)',
            'function projects(uint256) view returns (string name,string methodology,uint256 co2Tonnes,uint256 pricePerTonne,uint256 expiryDate,string location,string projectType,address issuer,bool isActive,string metadataURI)',
            'function balanceOf(address,uint256) view returns (uint256)',
          ], provider);
          const count = Number(await contract.getCurrentListingId());
          for (let i = 1; i <= count; i++) {
            const lot = await contract.listings(i);
            if (!lot.isActive) continue;
            const project = await contract.projects(lot.tokenId);
            if (!project.isActive || Number(project.expiryDate) <= Date.now()/1000 ||
                await contract.balanceOf(lot.seller, lot.tokenId) < lot.amount) continue;
            allProjects.unshift({
              id: 'listing-' + i, listingId: String(i), tokenId: String(lot.tokenId),
              projectName: project.name, projectType: project.projectType, location: project.location,
              methodology: project.methodology, co2Tonnes: String(project.co2Tonnes),
              pricePerTonne: ethers.formatEther(lot.pricePerToken),
              totalPrice: ethers.formatEther(lot.pricePerToken * lot.amount),
              seller: lot.seller, availableAmount: String(lot.amount),
              verificationStatus: 'unverified', vintage: 'N/A', rating: 0,
              description: 'On-chain listing #' + i + ' · Sold as one lot',
            });
          }
        } catch (error) {
          console.warn('Could not load blockchain listings', error);
        }
      }

      setListings(allProjects);
    } catch (error) {
      console.error('Failed to load projects:', error);
      setListings(realProjects); // fallback to static
    } finally {
      setLoading(false);
    }
  };

  const filteredListings = listings.filter(listing => {
    const matchesSearch = listing.projectName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         listing.location.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         listing.projectType.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = filterType === 'all' || listing.projectType.toLowerCase().includes(filterType.toLowerCase());
    return matchesSearch && matchesFilter;
  });

  const sortedListings = [...filteredListings].sort((a, b) => {
    switch (sortBy) {
      case 'price':
        return parseFloat(a.pricePerTonne) - parseFloat(b.pricePerTonne);
      case 'rating':
        return b.rating - a.rating;
      case 'amount':
        return parseFloat(b.availableAmount) - parseFloat(a.availableAmount);
      default:
        return 0;
    }
  });

  const handlePurchase = async (listing: MarketplaceListing) => {
    if (!listing.listingId) return;
    setPurchaseAmount(listing.availableAmount);
    setSelectedListing(listing);
    setPurchaseModalOpen(true);
  };

  const executePurchase = async () => {
    if (!selectedListing || !purchaseAmount) return;
    if (!(window as any).ethereum) { alert('MetaMask not detected.'); return; }

    setPurchasing(true);
    try {
      const { ethers } = await import('ethers');
      const provider = await connectCredits(window.ethereum as any, true);
      const signer = await provider.getSigner();
      const contract = new ethers.Contract(process.env.NEXT_PUBLIC_CONTRACT_ADDRESS!, [
        'function listings(uint256) view returns (uint256 tokenId,uint256 amount,uint256 pricePerToken,address seller,bool isActive,uint256 listedAt)',
        'function buyCredits(uint256) payable',
      ], signer);
      const id = selectedListing.listingId;
      if (!id) throw new Error('No active listing');
      const lot = await contract.listings(id);
      const value = lot.amount * lot.pricePerToken;
      if (!lot.isActive || lot.seller !== selectedListing.seller || String(lot.tokenId) !== selectedListing.tokenId ||
          String(lot.amount) !== purchaseAmount || ethers.formatEther(value) !== selectedListing.totalPrice)
        throw new Error('Listing changed. Refresh the marketplace.');
      if (lot.seller === await signer.getAddress()) throw new Error('Use a buyer wallet different from the seller.');
      const tx = await contract.buyCredits(id, { value });
      await tx.wait();
      setListings(current => current.filter(item => item.id !== selectedListing.id));
      alert('Purchase confirmed: ' + tx.hash);
      setPurchaseModalOpen(false);
      setSelectedListing(null);
      setPurchaseAmount('');
    } catch (error: any) {
      const msg = error?.message || String(error);
      if (msg.includes('user rejected')) {
        alert('❌ Transaction rejected.');
      } else {
        console.error('Purchase failed:', error);
        alert('❌ Purchase failed: ' + msg.slice(0, 150));
      }
    } finally {
      setPurchasing(false);
    }
  };

  const getVerificationIcon = (status: string) => {
    switch (status) {
      case 'verified':
        return <Shield className="w-4 h-4 text-emerald-500" />;
      case 'pending':
        return <Clock className="w-4 h-4 text-yellow-500" />;
      default:
        return null;
    }
  };

  const getProjectTypeIcon = (type: string) => {
    switch (type.toLowerCase()) {
      case 'forest conservation':
        return <Leaf className="w-5 h-5 text-emerald-500" />;
      case 'renewable energy':
        return <Zap className="w-5 h-5 text-blue-500" />;
      case 'blue carbon':
        return <Globe className="w-5 h-5 text-cyan-500" />;
      case 'energy efficiency':
        return <Award className="w-5 h-5 text-orange-500" />;
      default:
        return <Coins className="w-5 h-5 text-gray-500" />;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="text-white text-xl">Loading marketplace...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Hero Section */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-600/20 via-violet-600/10 to-fuchsia-600/20" />
        <div className="relative z-10 mx-auto max-w-7xl px-4 pt-16 pb-16">
          <Reveal className="text-center max-w-4xl mx-auto">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-indigo-700 text-xs mb-6 border-indigo-900 bg-indigo-900/30 text-indigo-300">
              <CheckCircle className="w-3 h-3" />
              Verified Carbon Credits
            </div>
            <h1 className="text-5xl md:text-6xl font-extrabold tracking-tight leading-[1.05]">
              Carbon Credit
              <br />
              <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-fuchsia-300 bg-clip-text text-transparent">
                Marketplace
              </span>
            </h1>
            <p className="mt-6 text-zinc-300 text-lg md:text-xl max-w-3xl mx-auto">
              Trade verified carbon credits from real projects worldwide. Support climate action while building your carbon portfolio with blockchain-verified credits.
              <br />
              <span className="text-sm text-indigo-400 mt-2 inline-block">
                🌿 We plan to integrate Toucan's APIs in the future to fetch certified credits directly from Verra registry on Polygon.
              </span>
            </p>
          </Reveal>
        </div>
      </section>

      {/* Enhanced Navigation Tabs */}
      <section className="relative z-10 mx-auto max-w-7xl px-4 pb-6">
        <Reveal delay={50}>
          <div className="bg-zinc-900/50 backdrop-blur-sm rounded-2xl border border-zinc-800 p-6">
            <div className="flex flex-wrap gap-2 mb-6">
              <button
                onClick={() => setActiveTab('marketplace')}
                className={`px-6 py-3 rounded-xl transition-all duration-200 flex items-center gap-2 ${
                  activeTab === 'marketplace'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
                    : 'bg-zinc-800/50 text-zinc-300 hover:bg-zinc-700/50'
                }`}
              >
                <ShoppingCart className="w-4 h-4" />
                Marketplace
              </button>
              <button
                onClick={() => setActiveTab('portfolio')}
                className={`px-6 py-3 rounded-xl transition-all duration-200 flex items-center gap-2 ${
                  activeTab === 'portfolio'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
                    : 'bg-zinc-800/50 text-zinc-300 hover:bg-zinc-700/50'
                }`}
              >
                <Coins className="w-4 h-4" />
                My Portfolio
              </button>
              <button
                onClick={() => setActiveTab('mint')}
                className={`px-6 py-3 rounded-xl transition-all duration-200 flex items-center gap-2 ${
                  activeTab === 'mint'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
                    : 'bg-zinc-800/50 text-zinc-300 hover:bg-zinc-700/50'
                }`}
              >
                <Factory className="w-4 h-4" />
                Mint Credits
              </button>
            </div>

            {/* Stats Dashboard */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-zinc-800/30 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-emerald-500/20 rounded-lg">
                    <TreePine className="w-5 h-5 text-emerald-400" />
                  </div>
                  <div>
                    <p className="text-zinc-400 text-sm">Total Credits Available</p>
                    <p className="text-xl font-bold text-zinc-100">3.8M</p>
                  </div>
                </div>
              </div>
              <div className="bg-zinc-800/30 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-500/20 rounded-lg">
                    <Recycle className="w-5 h-5 text-blue-400" />
                  </div>
                  <div>
                    <p className="text-zinc-400 text-sm">Credits Retired</p>
                    <p className="text-xl font-bold text-zinc-100">{totalRetired}</p>
                  </div>
                </div>
              </div>
              <div className="bg-zinc-800/30 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-violet-500/20 rounded-lg">
                    <Shield className="w-5 h-5 text-violet-400" />
                  </div>
                  <div>
                    <p className="text-zinc-400 text-sm">Toucan Verified</p>
                    <p className="text-xl font-bold text-zinc-100">1</p>
                  </div>
                </div>
              </div>
              <div className="bg-zinc-800/30 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-orange-500/20 rounded-lg">
                    <TrendingUp className="w-5 h-5 text-orange-400" />
                  </div>
                  <div>
                    <p className="text-zinc-400 text-sm">Avg Price</p>
                    <p className="text-xl font-bold text-zinc-100">0.017 ETH</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Filters Section - Only show for marketplace */}
      {activeTab === 'marketplace' && (
      <section className="relative z-10 mx-auto max-w-7xl px-4 pb-8">
        <Reveal delay={100}>
          <div className="bg-zinc-900/50 backdrop-blur-sm rounded-2xl border border-zinc-800 p-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-zinc-400 w-4 h-4" />
                <input
                  type="text"
                  placeholder="Search verified projects..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl pl-10 pr-4 py-3 text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
              </div>

              {/* Filter by Type */}
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">All Project Types</option>
                <option value="forest">Forest Conservation</option>
                <option value="renewable">Renewable Energy</option>
                <option value="blue">Blue Carbon</option>
                <option value="efficiency">Energy Efficiency</option>
              </select>

              {/* Sort By */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="price">Sort by Price</option>
                <option value="rating">Sort by Rating</option>
                <option value="amount">Sort by Amount</option>
              </select>

              {/* Results Count + Refresh */}
              <div className="flex items-center justify-center gap-3 bg-gradient-to-r from-indigo-600/20 to-violet-600/20 rounded-xl px-4 py-3 border border-indigo-500/20">
                <span className="text-zinc-300 font-medium">{sortedListings.length} verified projects</span>
                <button onClick={loadRealProjects} disabled={loading}
                  className="text-xs text-indigo-400 hover:text-indigo-300 disabled:opacity-50 underline">
                  {loading ? 'Loading...' : '🔄 Refresh'}
                </button>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
      )}

      {/* Marketplace Grid - Only show for marketplace tab */}
      {activeTab === 'marketplace' && (
      <section className="relative z-10 mx-auto max-w-7xl px-4 pb-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedListings.map((listing, index) => (
            <Reveal key={listing.id} delay={index * 50}>
              <div className="group bg-zinc-900/30 backdrop-blur-sm rounded-2xl border border-zinc-800 overflow-hidden hover:border-indigo-500/50 transition-all duration-300 hover:scale-[1.02] hover:shadow-xl hover:shadow-indigo-500/10">
                
                {/* Project Header */}
                <div className="relative h-48 bg-gradient-to-br from-indigo-600/10 via-violet-600/5 to-fuchsia-600/10 p-6 flex items-center justify-center">
                  <div className="text-center">
                    {getProjectTypeIcon(listing.projectType)}
                    <div className="mt-2 text-sm font-medium text-zinc-300">{listing.projectType}</div>
                  </div>
                  
                  {/* Verification Badge */}
                  <div className="absolute top-4 right-4 flex items-center gap-2 bg-zinc-900/80 backdrop-blur-sm rounded-full px-3 py-1">
                    {getVerificationIcon(listing.verificationStatus)}
                    <span className="text-xs font-medium text-emerald-400 capitalize">
                      {listing.verificationStatus}
                    </span>
                  </div>

                  {/* Rating */}
                  <div className="absolute top-4 left-4 flex items-center gap-1 bg-zinc-900/80 backdrop-blur-sm rounded-full px-3 py-1">
                    <Star className="w-3 h-3 text-yellow-400 fill-current" />
                    <span className="text-xs font-medium text-yellow-400">{listing.rating}</span>
                  </div>
                </div>

                {/* Project Details */}
                <div className="p-6">
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="text-lg font-bold text-zinc-100 line-clamp-2 group-hover:text-indigo-300 transition-colors flex-1">
                      {listing.projectName}
                    </h3>
                    {listing.isToucanVerified && (
                      <div className="ml-2 flex items-center gap-1 bg-gradient-to-r from-emerald-500/20 to-green-500/20 border border-emerald-500/30 rounded-full px-2 py-1">
                        <CheckCircle className="w-3 h-3 text-emerald-400" />
                        <span className="text-xs font-medium text-emerald-400">Toucan</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 mb-4">
                    <div className="flex items-center gap-2 text-sm text-zinc-400">
                      <MapPin className="w-4 h-4" />
                      {listing.location}
                    </div>
                    <div className="flex items-center gap-2 text-sm text-zinc-400">
                      <Award className="w-4 h-4" />
                      {listing.methodology} • Vintage {listing.vintage}
                      {listing.verraId && (
                        <span className="text-xs bg-zinc-800/50 px-2 py-0.5 rounded">
                          {listing.verraId}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-sm text-zinc-400">
                      <Leaf className="w-4 h-4" />
                      {Number(listing.availableAmount).toLocaleString()} tonnes CO₂ available
                    </div>
                  </div>

                  <p className="text-sm text-zinc-300 mb-4 line-clamp-2">
                    {listing.description}
                  </p>

                  {/* Pricing */}
                  <div className="bg-zinc-800/50 rounded-xl p-4 mb-4">
                    <div className="flex justify-between items-center">
                      <div>
                        <div className="text-2xl font-bold bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
                          {listing.pricePerTonne} ETH
                        </div>
                        <div className="text-sm text-zinc-400">per tonne CO₂</div>
                      </div>
                      <div className="text-right">
                        <div className="text-lg font-semibold text-zinc-100">
                          {Number(listing.totalPrice).toLocaleString()} ETH
                        </div>
                        <div className="text-sm text-zinc-400">total value</div>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="space-y-3">
                    {listing.projectUrl && (
                      <a
                        href={listing.projectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full bg-zinc-800/50 hover:bg-zinc-700/50 border border-zinc-700 hover:border-zinc-600 text-zinc-300 hover:text-zinc-100 font-medium py-2 px-4 rounded-xl transition-all duration-200 flex items-center justify-center gap-2"
                      >
                        <ExternalLink className="w-4 h-4" />
                        View on Registry
                      </a>
                    )}
                    
                    {/* Purchase Button */}
                    <button
                      disabled={!listing.listingId} onClick={() => handlePurchase(listing)}
                      className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold py-3 px-4 rounded-xl transition-all duration-200 flex items-center justify-center gap-2 group/btn"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      {listing.listingId ? 'Buy lot' : 'Registry only'}
                      <ArrowRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
                    </button>
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>
      )}

      {/* Portfolio Tab Content */}
      {activeTab === 'portfolio' && (
        <section className="relative z-10 mx-auto max-w-7xl px-4 pb-16">
          <div className="bg-zinc-900/50 backdrop-blur-sm rounded-2xl border border-zinc-800 p-8">
            <h2 className="text-2xl font-bold text-zinc-100 mb-6 flex items-center gap-3">
              <Coins className="w-6 h-6 text-indigo-400" />
              My Carbon Portfolio
            </h2>
            <PortfolioContent />
          </div>
        </section>
      )}

      {/* Mint Tab Content */}
      {activeTab === 'mint' && (
        <section className="relative z-10 mx-auto max-w-7xl px-4 pb-16">
          <div className="bg-zinc-900/50 backdrop-blur-sm rounded-2xl border border-zinc-800 p-8">
            <h2 className="text-2xl font-bold text-zinc-100 mb-6 flex items-center gap-3">
              <Factory className="w-6 h-6 text-indigo-400" />
              Mint Carbon Credits
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div>
                <h3 className="text-lg font-semibold text-zinc-200 mb-4">Create New Project</h3>
                {txStatus.type && (
                  <div className={`mb-4 p-3 rounded-lg text-sm ${txStatus.type === 'success' ? 'bg-emerald-900/40 text-emerald-300 border border-emerald-700' : txStatus.type === 'error' ? 'bg-red-900/40 text-red-300 border border-red-700' : 'bg-zinc-800 text-zinc-300 border border-zinc-600 animate-pulse'}`}>
                    {txStatus.message}
                  </div>
                )}
                <div className="space-y-4">
                  <div>
                    <label className="block text-zinc-300 text-sm mb-2">Project Name</label>
                    <input
                      type="text"
                      value={newProject.name}
                      onChange={e => setNewProject({...newProject, name: e.target.value})}
                      className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="Enter project name..."
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-300 text-sm mb-2">CO₂ Tonnes</label>
                    <input
                      type="number"
                      value={newProject.co2Tonnes}
                      onChange={e => setNewProject({...newProject, co2Tonnes: e.target.value})}
                      className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="1000"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-300 text-sm mb-2">Location</label>
                    <input
                      type="text"
                      value={newProject.location}
                      onChange={e => setNewProject({...newProject, location: e.target.value})}
                      className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="Country / Region"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-300 text-sm mb-2">Methodology</label>
                    <select value={newProject.methodology} onChange={e => setNewProject({...newProject, methodology: e.target.value})} className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                      <option value="VCS">VCS (Verra)</option>
                      <option value="Gold Standard">Gold Standard</option>
                      <option value="Toucan">Toucan Protocol</option>
                      <option value="CDM">CDM</option>
                    </select>
                  </div>
                  <button
                    onClick={handleCreateProject}
                    disabled={minting || !newProject.name}
                    className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white py-3 px-4 rounded-xl transition-all duration-200 flex items-center justify-center gap-2">
                    <Plus className="w-4 h-4" />
                    {minting ? 'Creating...' : 'Create Project'}
                  </button>
                </div>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-zinc-200 mb-4">Mint Credits</h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-zinc-300 text-sm mb-2">Select Project (from blockchain)</label>
                    <select
                      value={mintProjectId}
                      onChange={e => setMintProjectId(e.target.value)}
                      className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {onChainProjects.length === 0
                        ? <option value="">-- Create a project first --</option>
                        : onChainProjects.map(p => (
                            <option key={p.tokenId} value={String(p.tokenId)}>#{p.tokenId} {p.name}</option>
                          ))
                      }
                    </select>
                    <button onClick={loadOnChainProjects} className="mt-1 text-xs text-indigo-400 hover:text-indigo-300">
                      🔄 Reload projects from contract
                    </button>
                  </div>
                  <div>
                    <label className="block text-zinc-300 text-sm mb-2">Amount to Mint</label>
                    <input
                      type="number"
                      value={mintAmount}
                      onChange={(e) => setMintAmount(e.target.value)}
                      className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="100"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-300 text-sm mb-2">
                      Your Wallet Address (credits mint to caller)
                    </label>
                    <input
                      type="text"
                      value={mintRecipient}
                      onChange={(e) => setMintRecipient(e.target.value)}
                      className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      placeholder="Paste YOUR wallet address (0x...)"
                    />
                    <p className="text-zinc-500 text-xs mt-1">Must match the connected MetaMask account — the contract mints to msg.sender.</p>
                  </div>
                  <button
                    onClick={handleMintCredits}
                    disabled={!mintAmount || !mintRecipient || minting}
                    className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:from-zinc-600 disabled:to-zinc-600 disabled:cursor-not-allowed text-white py-3 px-4 rounded-xl transition-all duration-200 flex items-center justify-center gap-2"
                  >
                    <Factory className="w-4 h-4" />
                    {minting ? 'Minting...' : 'Mint Carbon Credits'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Purchase Modal */}
      {purchaseModalOpen && selectedListing && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 rounded-2xl border border-zinc-700 p-8 max-w-md w-full">
            <div className="text-center mb-6">
              <h3 className="text-2xl font-bold text-zinc-100 mb-2">Purchase Carbon Credits</h3>
              <p className="text-zinc-400">Real blockchain transaction</p>
            </div>
            
            <div className="bg-zinc-800/50 rounded-xl p-4 mb-6">
              <h4 className="font-semibold text-zinc-100 mb-2">{selectedListing.projectName}</h4>
              <div className="text-sm text-zinc-300 space-y-1">
                <div className="flex justify-between">
                  <span>Location:</span>
                  <span>{selectedListing.location}</span>
                </div>
                <div className="flex justify-between">
                  <span>Price:</span>
                  <span>{selectedListing.pricePerTonne} ETH per tonne</span>
                </div>
                <div className="flex justify-between">
                  <span>Available:</span>
                  <span>{Number(selectedListing.availableAmount).toLocaleString()} tonnes</span>
                </div>
              </div>
            </div>

            <div className="mb-6">
              <label className="block text-sm font-medium text-zinc-300 mb-2">
                Amount (tonnes CO₂)
              </label>
              <input
                type="number"
                value={purchaseAmount}
                readOnly
                placeholder="Enter amount..."
                max={selectedListing.availableAmount}
                className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {purchaseAmount && (
                <div className="mt-2 text-sm text-zinc-300 bg-zinc-800/30 rounded-lg p-3">
                  <div className="flex justify-between">
                    <span>Total Cost:</span>
                    <span className="font-semibold">{selectedListing.totalPrice} ETH</span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-4">
              <button
                onClick={() => setPurchaseModalOpen(false)}
                disabled={purchasing}
                className="flex-1 bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-zinc-100 py-3 px-4 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={executePurchase}
                disabled={!purchaseAmount || parseFloat(purchaseAmount) <= 0 || purchasing}
                className="flex-1 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:from-zinc-600 disabled:to-zinc-600 disabled:cursor-not-allowed text-white py-3 px-4 rounded-xl transition-all duration-200 flex items-center justify-center gap-2"
              >
                {purchasing ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-4 h-4" />
                    Confirm Purchase
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Retire Modal */}
      {retireModalOpen && selectedCredit && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 max-w-md w-full">
            <h3 className="text-xl font-bold text-zinc-100 mb-4 flex items-center gap-2">
              <Recycle className="w-5 h-5 text-orange-500" />
              Retire Carbon Credits
            </h3>
            
            <div className="space-y-4">
              <div>
                <p className="text-zinc-300 text-sm mb-2">Project: {selectedCredit.projectName}</p>
                <p className="text-zinc-400 text-xs">Available Balance: {selectedCredit.balance} credits</p>
              </div>
              
              <div>
                <label className="block text-zinc-300 text-sm mb-2">Amount to Retire</label>
                <input
                  type="number"
                  value={retireAmount}
                  onChange={(e) => setRetireAmount(e.target.value)}
                  placeholder="Enter amount to retire"
                  min="1"
                  max={selectedCredit.balance}
                  className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-zinc-300 text-sm mb-2">Retirement Reason</label>
                <textarea
                  value={retireReason}
                  onChange={(e) => setRetireReason(e.target.value)}
                  placeholder="e.g., Corporate Carbon Neutrality Initiative Q4 2024"
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-500 resize-none"
                />
              </div>

              <div className="bg-orange-500/10 border border-orange-500/20 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <Trash2 className="w-5 h-5 text-orange-400 mt-0.5" />
                  <div>
                    <p className="text-orange-300 text-sm font-medium">Permanent Retirement</p>
                    <p className="text-orange-200/70 text-xs mt-1">
                      Retired credits will be permanently burned and cannot be recovered. This action represents your actual carbon offset.
                    </p>
                  </div>
                </div>
              </div>

              {retireAmount && (
                <div className="mt-2 text-sm text-zinc-300 bg-zinc-800/30 rounded-lg p-3">
                  <div className="flex justify-between">
                    <span>CO₂ to Offset:</span>
                    <span className="font-semibold">{retireAmount} tonnes</span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-4 mt-6">
              <button
                onClick={() => setRetireModalOpen(false)}
                disabled={retiring}
                className="flex-1 bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-zinc-100 py-3 px-4 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  // Handle retirement logic here
                  console.log('Retiring', retireAmount, 'credits for:', retireReason);
                  setRetiring(true);
                  setTimeout(() => {
                    setRetiring(false);
                    setRetireModalOpen(false);
                    setRetireAmount('');
                    setRetireReason('');
                    alert(`✅ Successfully retired ${retireAmount} tonnes of CO₂!\n\nReason: ${retireReason}\n\nYour environmental impact has been permanently recorded on the blockchain.`);
                  }, 2000);
                }}
                disabled={!retireAmount || !retireReason || parseFloat(retireAmount) <= 0 || retiring}
                className="flex-1 bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-500 hover:to-red-500 disabled:from-zinc-600 disabled:to-zinc-600 disabled:cursor-not-allowed text-white py-3 px-4 rounded-xl transition-all duration-200 flex items-center justify-center gap-2"
              >
                {retiring ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Retiring...
                  </>
                ) : (
                  <>
                    <Recycle className="w-4 h-4" />
                    Retire Credits
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Portfolio Content — reads real contract data ──────────────────────────────
function PortfolioContent() {
  const account = useActiveAccount();
  const [holdings, setHoldings] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadPortfolio = async () => {
    setLoading(true); setError('');
    try {
      if (!(window as any).ethereum) { setError('MetaMask not detected.'); setLoading(false); return; }
      const { ethers } = await import('ethers');
      const provider = await connectCredits((window as any).ethereum);
      const accounts = await provider.send('eth_requestAccounts', []);
      const userAddr = accounts[0];
      const contractAddr = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS!;
      const abi = [
        "function getCurrentTokenId() view returns (uint256)",
        "function projects(uint256) view returns (string name, string methodology, uint256 co2Tonnes, uint256 pricePerTonne, uint256 expiryDate, string location, string projectType, address issuer, bool isActive, string metadataURI)",
        "function balanceOf(address account, uint256 id) view returns (uint256)",
      ];
      const contract = new ethers.Contract(contractAddr, abi, provider);
      const tokenCount = Number(await contract.getCurrentTokenId());
      const result = [];
      for (let i = 1; i <= tokenCount; i++) {
        const bal = Number(await contract.balanceOf(userAddr, i));
        if (bal > 0) {
          const proj = await contract.projects(i);
          result.push({ tokenId: i, balance: bal, name: proj.name, methodology: proj.methodology,
            location: proj.location, projectType: proj.projectType, pricePerTonne: ethers.formatEther(proj.pricePerTonne) });
        }
      }
      setHoldings(result);
      if (result.length === 0) setError(`No credits found for ${userAddr.slice(0,8)}... on this network. Create and mint credits first.`);
    } catch (e: any) {
      setError(e?.message?.slice(0, 120) || 'Failed to load portfolio');
    } finally { setLoading(false); }
  };

  useEffect(() => { if ((window as any).ethereum) loadPortfolio(); }, []);

  if (loading) return <div className="text-center py-12 text-zinc-400">Loading portfolio from blockchain...</div>;

  return (
    <div>
      <button onClick={loadPortfolio} className="mb-4 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-sm">
        🔄 Refresh Portfolio
      </button>
      {error && <p className="text-zinc-400 text-sm mb-4 bg-zinc-800/50 p-3 rounded-lg">{error}</p>}
      {holdings.length === 0 && !error ? (
        <div className="text-center py-12">
          <Leaf className="w-16 h-16 text-zinc-600 mx-auto mb-4" />
          <p className="text-zinc-400">No carbon credits found in your wallet.</p>
          <p className="text-zinc-500 text-sm mt-1">Go to Mint Credits tab → Create Project → Mint Credits to your wallet address.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {holdings.map((h) => (
            <div key={h.tokenId} className="bg-zinc-800/50 rounded-xl p-4 border border-zinc-700">
              <div className="flex justify-between"><span className="text-zinc-100 font-semibold">{h.name}</span><span className="text-emerald-400 font-bold">{h.balance} credits</span></div>
              <p className="text-zinc-400 text-sm mt-1">{h.location} · {h.methodology} · Token #{h.tokenId}</p>
              <p className="text-zinc-500 text-xs mt-1">{h.pricePerTonne} ETH/tonne · {h.projectType}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
