set -e
bash gpu/prep.sh
ln -sfn ../starter/node_modules app/node_modules          # 两边锁的是同一个 three 版本，不重复装
node app/build.mjs
