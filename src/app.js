import { defineAsyncComponent } from 'vue'
import homeright from '../src/components/hoemright.vue';
import typewriter from './components/typewriter.vue';
import loader from './components/loader.vue';
import polarchart from './components/polarchart.vue';
import MusicEntrance from './components/MusicEntrance.vue';
import config from './config.js';
import { getCookie } from './utils/cookieUtils.js';
import { setMeta,getFormattedDate,dataConsole } from './utils/common.js';
import { useDisplay } from 'vuetify'
import { animate } from 'animejs'

const extractShareId = (input) => {
  if (!input) return '';
  const m = input.match(/\/p\/([a-zA-Z0-9]+)\/?$/);
  return m ? m[1] : input.trim();
};

const tab1 = defineAsyncComponent(() => import('./components/tabs/tab1.vue'))
const tab2 = defineAsyncComponent(() => import('./components/tabs/tab2.vue'))
const tab3 = defineAsyncComponent(() => import('./components/tabs/tab3.vue'))
const tab4 = defineAsyncComponent(() => import('./components/tabs/tab4.vue'))
const tab5 = defineAsyncComponent(() => import('./components/tabs/tab5.vue'))

export default {
  components: {
    tab1,tab2,tab3,tab4,tab5,loader,homeright,typewriter,polarchart,MusicEntrance
  },
  setup() {
    const { xs,sm,md } = useDisplay();
    return { xs,sm,md };
  },
  data() {
    return {
      isloading:true,
      isClearScreen: false,
      // 跨域同步：优先 URL hash → localStorage → 默认值
      ceruShareId: (() => {
        const hash = window.location.hash.match(/share=([a-zA-Z0-9]+)/);
        if (hash) return hash[1];
        return extractShareId(localStorage.getItem('ceru-share-id')) || config.musicPlayer.shareId;
      })(),
      formattedDate:"",
      configdata: config,
      dialog1: false,
      dialog2: false,
      personalizedtags: null,
      videosrc: '',
      ismusicplayer: false,
      isPlaying:false,
      playlistIndex: 0,
      audioLoading: false,
      volume: Math.min(100, Math.max(0, Number(localStorage.getItem('music-volume') ?? 70) || 0)),
      musicinfo: [],
      musicinfoLoading:false,
      lyrics:{},
      socialPlatformIcons: null,
      isExpanded: false,
      clockTimer: null,
      // Web Audio API — 音乐可视化
      audioContext: null,
      analyserNode: null,
      audioSourceNode: null,
      stackicons:[
        {icon:"mdi-vuejs",color:"green", model: false,tip: 'vue'},
        {icon:"mdi-language-javascript",color:"#CAD300", model: false,tip: 'javascript'},
        {icon:"mdi-language-css3",color:"blue", model: false,tip: 'css'},
        {icon:"mdi-language-html5",color:"red", model: false,tip: 'html'},
        {icon:"$vuetify",color:"#1697F6", model: false,tip: 'vuetify'},
      ],
      projectcards:null,
      tab: null,
      tabs: [
        {
          icon: 'mdi-pencil-plus',
          text: '样式预览',
          value: 'tab-1',
          component: "tab1",
        },
        {
          icon: 'mdi-wallpaper',
          text: '背景预览',
          value: 'tab-2',
          component: "tab2",
        },
        {
          icon: 'mdi-music-circle-outline',
          text: '音乐播放',
          value: 'tab-3',
          component: "tab3",
        },
        {
          icon: 'mdi-palette-swatch',
          text: '个性化',
          value: 'tab-4',
          component: "tab4",
        },
        {
          icon: 'mdi-music-box-multiple',
          text: 'Folia',
          value: 'tab-5',
          component: "tab5",
        },
      ],

    };
  },
  async mounted() {
    if(import.meta.env.VITE_CONFIG){
      this.configdata = JSON.parse(import.meta.env.VITE_CONFIG);
    }
    this.projectcards = this.configdata.projectcards;this.socialPlatformIcons = this.configdata.socialPlatformIcons;
    this.personalizedtags = this.configdata.tags;
    this.isloading = true;
    const storedId = localStorage.getItem('ceru-share-id');
    if (storedId && storedId !== extractShareId(storedId)) {
      localStorage.setItem('ceru-share-id', extractShareId(storedId));
    }
    let imageurl = "";
    this.dataConsole();
    this.setMeta(this.configdata.metaData.title,this.configdata.metaData.description,this.configdata.metaData.keywords,this.configdata.metaData.icon);
    
    imageurl = this.setMainProperty(imageurl);

    // The home page only shows the date. The pixel clock owns its own timer.
    const updateDate = () => {
      const now = new Date();
      this.formattedDate = this.getFormattedDate(now);
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      this.clockTimer = setTimeout(updateDate, midnight - now);
    };
    updateDate();

    // Wait for the wallpaper only. A failed thumbnail or stalled video must not block entry.
    await this.$nextTick();
    const media = imageurl ? new Image() : this.$refs.VdPlayer;
    if (media) {
      const ready = imageurl ? 'load' : 'loadeddata';
      const finish = () => {
        clearTimeout(timer);
        media.removeEventListener(ready, finish);
        media.removeEventListener('error', finish);
        this.releaseWallpaper = null;
        this.isloading = false;
      };
      const timer = setTimeout(finish, 1800);
      this.releaseWallpaper = finish;
      media.addEventListener(ready, finish);
      media.addEventListener('error', finish);
      if (imageurl) media.src = imageurl;
      else if (media.readyState >= 2 || media.error) finish();
    } else {
      this.isloading = false;
    }
    this.getMusicInfo();
  },

  beforeUnmount() {
    this.releaseWallpaper?.();
    clearTimeout(this.clockTimer);
    this.playlistRequest?.abort();
    this.clearPrefetch();
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
      this.analyserNode = null;
      this.audioSourceNode = null;
    }
    this._cleanupAvatarSpin();
  },

  watch:{
    isClearScreen(val){
      if(!this.videosrc){
        return
      }
      if(val){
        this.$refs.VdPlayer.style.zIndex = 0;
      }else{
        this.$refs.VdPlayer.style.zIndex = -100;
      }
    },
    dialog1(val) {
      if (!val) return
      this.$nextTick(() => {
        const card = this.$refs.dialogCard1?.$el
        if (card) {
          animate(card, { scale: [0.92, 1], opacity: [0, 1], duration: 350, ease: 'out(3)' })
        }
      })
    },
    dialog2(val) {
      if (!val) return
      this.$nextTick(() => {
        const card = this.$refs.dialogCard2?.$el
        if (card) {
          animate(card, { scale: [0.92, 1], opacity: [0, 1], duration: 350, ease: 'out(3)' })
        }
      })
    },
    volume(val) {
      if (this.$refs.audioPlayer) {
        this.$refs.audioPlayer.volume = val / 100;
      }
      localStorage.setItem('music-volume', val);
    },

  //若弹出框使得页面播放卡顿，可以先停止背景播放
  //   dialog1(val){
  //     if(val){
  //       this.$refs.VdPlayer.pause();
  //     }else{
  //       this.$refs.VdPlayer.play();
  //     }
  //  }
  },

  computed: {
    currentSong() {
      return this.musicinfo[this.playlistIndex];
    },
    audioPlayer() {
      return this.$refs.audioPlayer;
    },
    volumeIcon() {
      if (this.volume === 0) return 'mdi-volume-mute';
      if (this.volume < 34) return 'mdi-volume-low';
      if (this.volume < 67) return 'mdi-volume-medium';
      return 'mdi-volume-high';
    },
  },
  
  methods: {
    getCookie,setMeta,getFormattedDate,dataConsole,

    openMusicSpace() {
      this.updateIsPlaying(false);
      const foliaUrl = this.configdata.folia?.url || config.folia?.url;
      if (foliaUrl) {
        const target = new URL(foliaUrl);
        target.searchParams.set('from', 'leleo-home');
        window.location.assign(target.toString());
      }
    },

    setMainProperty(imageurl){
      const root = document.documentElement;
      let leleodata = this.getCookie("leleodata");
      if(leleodata){
        root.style.setProperty('--leleo-welcomtitle-color', `${leleodata.color.welcometitlecolor}`);
        root.style.setProperty('--leleo-vcard-color', `${leleodata.color.themecolor}`);
        root.style.setProperty('--leleo-brightness', `${leleodata.brightness}%`);
        root.style.setProperty('--leleo-blur', `${leleodata.blur}px`); 
      }else{
        root.style.setProperty('--leleo-welcomtitle-color', `${this.configdata.color.welcometitlecolor}`);
        root.style.setProperty('--leleo-vcard-color', `${this.configdata.color.themecolor}`);  
        root.style.setProperty('--leleo-brightness', `${this.configdata.brightness}%`);  
        root.style.setProperty('--leleo-blur', `${this.configdata.blur}px`);
      }
  
      let leleodatabackground = this.getCookie("leleodatabackground");
      const { xs } = useDisplay();
      if(leleodatabackground){
        if(xs.value){
          if(leleodatabackground.mobile.type == "pic"){
            root.style.setProperty('--leleo-background-image-url', `url('${leleodatabackground.mobile.datainfo.url}')`);
            imageurl = leleodatabackground.mobile.datainfo.url;
            return imageurl;
          }else{
            this.videosrc = leleodatabackground.mobile.datainfo.url;
          }
        }else{
          if(leleodatabackground.pc.type == "pic"){
            root.style.setProperty('--leleo-background-image-url', `url('${leleodatabackground.pc.datainfo.url}')`);
            imageurl = leleodatabackground.pc.datainfo.url;
            return imageurl;
          }else{
            this.videosrc = leleodatabackground.pc.datainfo.url;
          }
        }
          
      }else{
        if(xs.value){
          if(this.configdata.background.mobile.type == "pic"){
            root.style.setProperty('--leleo-background-image-url', `url('${this.configdata.background.mobile.datainfo.url}')`);
            imageurl = this.configdata.background.mobile.datainfo.url;
            return imageurl;
          }else{
            this.videosrc = this.configdata.background.mobile.datainfo.url;
          }
        }else{
          if(this.configdata.background.pc.type == "pic"){
            root.style.setProperty('--leleo-background-image-url', `url('${this.configdata.background.pc.datainfo.url}')`);
            imageurl = this.configdata.background.pc.datainfo.url;
            return imageurl;
          }else{
            this.videosrc = this.configdata.background.pc.datainfo.url;
          }
          
        }
      }
    },

    projectcardsShow(key){
      this.projectcards.forEach((item,index)=>{
        if(index!= key){
          item.show = false;
        }
      })
    },
    handleCancel(){
      this.dialog1 = false;
    },
    jump(url){
      window.open(url, '_blank', 'noopener,noreferrer').focus();
    },
    
    async getMusicInfo(){
      this.playlistRequest?.abort();
      const controller = new AbortController();
      this.playlistRequest = controller;
      const timer = setTimeout(() => controller.abort(), 8000);
      this.musicinfoLoading = true;
      try {
        const cfg = this.configdata.musicPlayer;
        if (cfg.mode === 'ceru-share') {
          const shareId = this.ceruShareId;
          const res = await fetch(`/api/share/playlist/${shareId}`, { signal: controller.signal });
          if (!res.ok) throw new Error('网络请求失败: ' + res.status);
          const data = await res.json();
          if (controller.signal.aborted) return false;
          this.musicinfo = (data.data.playlist.songs || []).map(song => ({
            title: song.name,
            author: song.singer,
            url: `/api/share/playlist/${shareId}/song/${song.songmid}/audio`,
            pic: (song.img || '').replace(/^http:\/\//, 'https://'),
            lrc: '',
          }));
        } else {
          const response = await fetch(`https://api.i-meto.com/meting/api?server=${cfg.server}&type=${cfg.type}&id=${cfg.id}`, { signal: controller.signal });
          if (!response.ok) throw new Error('网络请求失败');
          const songs = await response.json();
          if (controller.signal.aborted || !Array.isArray(songs)) return false;
          this.musicinfo = songs;
        }
        this.playlistIndex = 0;
        this.lyrics = {};
        return true;
      } catch (error) {
        if (!controller.signal.aborted) console.error('音乐加载失败:', error.message || error);
        return false;
      } finally {
        clearTimeout(timer);
        if (this.playlistRequest === controller) {
          this.musicinfoLoading = false;
          this.playlistRequest = null;
        }
      }
    },
    async updateCeruShareId(newId) {
      const id = extractShareId(newId);
      if (id) {
        this.ceruShareId = id;
        localStorage.setItem('ceru-share-id', id);
        // 跨域同步：更新 URL hash，其他域名打开相同 URL 即可同步歌单
        window.location.hash = 'share=' + id;
        if (await this.getMusicInfo()) this.updateAudio();
      }
    },
    musicplayershow(val) {
        if (val) {
          this.ismusicplayer = true
          this.$nextTick(() => {
            const el = this.$el?.querySelector('.musicplayer')
            if (el) {
              animate(el, {
                scale: [0.7, 1],
                opacity: [0, 1],
                duration: 420,
                ease: 'out(3)',
              })
            }
          })
        } else {
          const el = this.$el?.querySelector('.musicplayer')
          if (el) {
            animate(el, {
              scale: [1, 0.8],
              opacity: [1, 0],
              duration: 200,
              ease: 'in(2)',
              onComplete: () => { this.ismusicplayer = false }
            })
          } else {
            this.ismusicplayer = false
          }
        }
    },

    /* ── 头像平滑旋转 ── */
    _startAvatarSpin() {
      this._avatarTargetSpeed = 60
      this._avatarCurrentSpeed = this._avatarCurrentSpeed || 0
      this._avatarAngle = this._avatarAngle || 0
      this._avatarSnapping = false
      // GPU 合成提示
      const avEl = this.$el?.querySelector('.leleo-left-avatar .v-img')
      if (avEl) avEl.style.willChange = 'transform'
      if (this._avatarRaf) return
      let lastTime = performance.now()
      const tick = (now) => {
        const dt = Math.min((now - lastTime) / 1000, 0.1)
        lastTime = now

        if (this._avatarSnapping) {
          // 回正：平滑转到最近的 upright 角度
          const d = this._avatarSnapTarget - this._avatarAngle
          if (Math.abs(d) < 0.3) {
            this._avatarAngle = this._avatarSnapTarget
            this._avatarSnapping = false
            this._avatarCurrentSpeed = 0
            this._avatarRaf = null
            const el = this.$el?.querySelector('.leleo-left-avatar .v-img')
            if (el) { el.style.transform = ''; el.style.willChange = '' }
            return
          }
          this._avatarAngle += d * Math.min(dt * 5, 0.8)
        } else {
          // 旋转：平滑趋近目标速度
          const d = this._avatarTargetSpeed - this._avatarCurrentSpeed
          this._avatarCurrentSpeed += d * Math.min(dt * 3.5, 1)
          this._avatarAngle += this._avatarCurrentSpeed * dt
          // 目标为 0 且速度极低 → 进入回正
          if (this._avatarTargetSpeed === 0 && Math.abs(this._avatarCurrentSpeed) < 1) {
            this._avatarSnapTarget = Math.round(this._avatarAngle / 360) * 360
            this._avatarSnapping = true
          }
        }

        const el = this.$el?.querySelector('.leleo-left-avatar .v-img')
        if (el) el.style.transform = `rotate(${this._avatarAngle}deg)`
        this._avatarRaf = requestAnimationFrame(tick)
      }
      this._avatarRaf = requestAnimationFrame(tick)
    },
    _stopAvatarSpin() {
      this._avatarTargetSpeed = 0
      // rAF 继续跑，减速到 0 后自动停
    },
    _cleanupAvatarSpin() {
      this._avatarTargetSpeed = 0
      this._avatarCurrentSpeed = 0
      this._avatarSnapping = false
      if (this._avatarRaf) {
        cancelAnimationFrame(this._avatarRaf)
        this._avatarRaf = null
      }
      const el = this.$el?.querySelector('.leleo-left-avatar .v-img')
      if (el) { el.style.transform = ''; el.style.willChange = '' }
    },

    /**
     * 初始化 AudioContext + AnalyserNode（首次播放时调用）
     * createMediaElementSource 对同一个 audio 元素只能调用一次，因此做幂等处理
     */
    ensureAudioContext() {
      if (!this.audioContext) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.audioContext = new AudioCtx();
        this.analyserNode = this.audioContext.createAnalyser();
        this.analyserNode.fftSize = 256;
        this.analyserNode.smoothingTimeConstant = 0.6;

        this.audioSourceNode = this.audioContext.createMediaElementSource(this.$refs.audioPlayer);
        this.audioSourceNode.connect(this.analyserNode);
        this.analyserNode.connect(this.audioContext.destination);
      }
      if (this.audioContext.state === 'suspended') {
        return this.audioContext.resume();
      }
      return Promise.resolve();
    },

    togglePlay() {
      this.updateIsPlaying(!this.isPlaying);
    },
    previousTrack() {
      if (!this.musicinfo.length) return;
      this.updateCurrentIndex((this.playlistIndex + this.musicinfo.length - 1) % this.musicinfo.length);
    },
    nextTrack() {
      if (!this.musicinfo.length) return;
      this.updateCurrentIndex((this.playlistIndex + 1) % this.musicinfo.length);
    },
    async updateAudio() {
      this.clearPrefetch();
      await this.$nextTick(); // Vue has bound the new source before play().
      if (!this.currentSong?.url) return this.updateIsPlaying(false);
      this.audioLoading = this.audioPlayer.readyState < 3;
      if (this.audioPlayer.ended) this.audioPlayer.currentTime = 0;
      this.updateIsPlaying(true);
    },
    preloadNext() {
      if (!this.isPlaying || this.musicinfo.length < 2 || navigator.connection?.saveData) return;
      const nextIndex = (this.playlistIndex + 1) % this.musicinfo.length;
      const nextUrl = this.musicinfo[nextIndex]?.url;
      if (!nextUrl) return;
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.as = 'audio';
      link.href = nextUrl;
      link.setAttribute('data-audio-prefetch', '');
      document.head.appendChild(link);
    },
    clearPrefetch() {
      clearTimeout(this.prefetchTimer);
      document.head.querySelectorAll('link[data-audio-prefetch]').forEach(el => el.remove());
    },
    updateCurrentIndex(index) {
      if (!this.musicinfo[index] || this.musicinfoLoading) return;
      this.playlistIndex = index;
      this.updateAudio();
    },
    async updateIsPlaying(play) {
      const audio = this.audioPlayer;
      if (!audio) return;
      if (!play) {
        audio.pause();
        this.resetPlayback();
        return;
      }
      if (!this.currentSong?.url || this.musicinfoLoading) return;
      this.isPlaying = true;
      const song = this.currentSong;
      try {
        await this.ensureAudioContext();
        if (!this.isPlaying || song !== this.currentSong) return;
        audio.volume = this.volume / 100;
        await audio.play();
        if (this.isPlaying && song === this.currentSong) this._startAvatarSpin();
      } catch (error) {
        if (song === this.currentSong && error.name !== 'AbortError') this.resetPlayback();
      }
    },
    resetPlayback() {
      this.audioLoading = false;
      this.isPlaying = false;
      this._stopAvatarSpin();
      this.clearPrefetch();
    },
    updateLyrics(lyrics){
      this.lyrics = lyrics;
    },
    // 监听等待事件（缓冲不足）
    onWaiting() {
      this.audioLoading = this.isPlaying;
    },
    onCanPlay() {
      this.audioLoading = false;
      this.clearPrefetch();
      this.prefetchTimer = setTimeout(() => this.preloadNext(), 2000);
    },
    expandSwitch() {
      this.isExpanded = true;
    },
    collapseSwitch() {
      this.isExpanded = false;
    },
  }
};
